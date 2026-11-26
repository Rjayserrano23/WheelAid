<?php
declare(strict_types=1);

session_start();
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/db.php';

function jsonOut(array $payload, int $code = 200): never {
    http_response_code($code);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function bodyJSON(): array {
    $raw = file_get_contents('php://input');
    if (!$raw) return [];
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function requireUserId(): int {
    $uid = $_SESSION['user_id'] ?? null;
    if (!$uid) {
        jsonOut(['ok' => false, 'error' => 'Authentication required.'], 401);
    }
    return (int)$uid;
}

function fetchUserPayload(PDO $pdo, int $uid): ?array {
    $st = $pdo->prepare('SELECT user_id, full_name, email, phone, emergency_contact, license_verified FROM users WHERE user_id = ?');
    $st->execute([$uid]);
    $user = $st->fetch();
    if (!$user) return null;

    $vSt = $pdo->prepare('SELECT vehicle_id, label, vehicle_type, plate_number FROM vehicles WHERE user_id = ? ORDER BY vehicle_id DESC');
    $vSt->execute([$uid]);
    $user['vehicles'] = $vSt->fetchAll();
    return $user;
}

function fetchShopCatalog(PDO $pdo): array {
    $shops = $pdo->query('SELECT * FROM shops ORDER BY is_recommended DESC, shop_id ASC')->fetchAll();
    $services = $pdo->query('SELECT * FROM shop_services ORDER BY service_id ASC')->fetchAll();
    $techs = $pdo->query('SELECT * FROM technicians ORDER BY tech_id ASC')->fetchAll();
    $reviews = $pdo->query(
        'SELECT r.shop_id, r.rating, r.comment_text, r.created_at, u.full_name
         FROM reviews r
         INNER JOIN users u ON u.user_id = r.user_id
         ORDER BY r.review_id DESC'
    )->fetchAll();

    $svcByShop = [];
    foreach ($services as $s) {
        $svcByShop[$s['shop_id']][] = $s;
    }
    $techByShop = [];
    foreach ($techs as $t) {
        $techByShop[$t['shop_id']][] = $t;
    }
    $revByShop = [];
    foreach ($reviews as $r) {
        $revByShop[$r['shop_id']][] = $r;
    }

    foreach ($shops as &$shop) {
        $sid = $shop['shop_id'];
        $shop['services'] = $svcByShop[$sid] ?? [];
        $shop['technicians'] = $techByShop[$sid] ?? [];
        $shop['reviews'] = array_slice($revByShop[$sid] ?? [], 0, 6);
    }
    return $shops;
}

function fetchUserRequests(PDO $pdo, int $uid): array {
    $st = $pdo->prepare(
        'SELECT sr.*, s.shop_name, s.phone AS shop_phone,
                t.full_name AS tech_name, t.service_vehicle AS tech_vehicle, t.plate_number AS tech_plate,
                ss.service_name, r.rating AS rating_given, r.review_id
         FROM service_requests sr
         INNER JOIN shops s ON s.shop_id = sr.shop_id
         LEFT JOIN technicians t ON t.tech_id = sr.tech_id
         LEFT JOIN shop_services ss ON ss.service_id = sr.service_id
         LEFT JOIN reviews r ON r.request_id = sr.request_id
         WHERE sr.user_id = ?
         ORDER BY sr.request_id DESC'
    );
    $st->execute([$uid]);
    return $st->fetchAll();
}

function fetchUserNotifs(PDO $pdo, int $uid): array {
    $st = $pdo->prepare(
        'SELECT notif_id, request_id, title, message, target_hash, is_read, created_at
         FROM notifications
         WHERE user_id = ?
         ORDER BY notif_id DESC
         LIMIT 25'
    );
    $st->execute([$uid]);
    return $st->fetchAll();
}

$action = $_GET['action'] ?? '';
$input = bodyJSON();

try {
    $pdo = getPDO();
} catch (Throwable $e) {
    jsonOut([
        'ok' => false,
        'error' => 'Database connection failed: ' . $e->getMessage()
    ], 500);
}

try {
    switch ($action) {
        case 'bootstrap': {
            $uid = $_SESSION['user_id'] ?? null;
            $user = $uid ? fetchUserPayload($pdo, (int)$uid) : null;
            if ($uid && !$user) {
                unset($_SESSION['user_id']);
                $uid = null;
            }
            jsonOut([
                'ok' => true,
                'user' => $user,
                'shops' => fetchShopCatalog($pdo),
                'requests' => $user ? fetchUserRequests($pdo, (int)$uid) : [],
                'notifications' => $user ? fetchUserNotifs($pdo, (int)$uid) : [],
            ]);
        }

        case 'login': {
            $email = trim((string)($input['email'] ?? ''));
            $pass = (string)($input['password'] ?? '');
            $st = $pdo->prepare('SELECT user_id, password_hash FROM users WHERE email = ?');
            $st->execute([$email]);
            $row = $st->fetch();
            if (!$row || !password_verify($pass, $row['password_hash'])) {
                jsonOut(['ok' => false, 'error' => 'Invalid email or password.'], 401);
            }
            $_SESSION['user_id'] = (int)$row['user_id'];
            jsonOut([
                'ok' => true,
                'user' => fetchUserPayload($pdo, (int)$row['user_id']),
                'requests' => fetchUserRequests($pdo, (int)$row['user_id']),
                'notifications' => fetchUserNotifs($pdo, (int)$row['user_id']),
            ]);
        }

        case 'demo_login': {
            $st = $pdo->query("SELECT user_id FROM users ORDER BY user_id ASC LIMIT 1");
            $row = $st->fetch();
            if (!$row) {
                jsonOut(['ok' => false, 'error' => 'No seeded users found. Import seed.sql first.'], 404);
            }
            $uid = (int)$row['user_id'];
            $_SESSION['user_id'] = $uid;
            jsonOut([
                'ok' => true,
                'user' => fetchUserPayload($pdo, $uid),
                'requests' => fetchUserRequests($pdo, $uid),
                'notifications' => fetchUserNotifs($pdo, $uid),
            ]);
        }

        case 'register': {
            $name = trim((string)($input['full_name'] ?? ''));
            $email = trim((string)($input['email'] ?? ''));
            $phone = trim((string)($input['phone'] ?? ''));
            $pass = (string)($input['password'] ?? '');
            if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($pass) < 8) {
                jsonOut(['ok' => false, 'error' => 'Invalid registration fields.'], 422);
            }
            $hash = password_hash($pass, PASSWORD_BCRYPT);
            $pdo->beginTransaction();
            $st = $pdo->prepare('INSERT INTO users (full_name, email, phone, password_hash, license_verified) VALUES (?, ?, ?, ?, 1)');
            $st->execute([$name, $email, $phone, $hash]);
            $uid = (int)$pdo->lastInsertId();

            $nSt = $pdo->prepare('INSERT INTO notifications (user_id, title, message, target_hash) VALUES (?, ?, ?, ?)');
            $nSt->execute([$uid, 'Account created', 'Welcome to WheelAid! Your license verification is active.', '#profile']);
            $pdo->commit();

            $_SESSION['user_id'] = $uid;
            jsonOut([
                'ok' => true,
                'user' => fetchUserPayload($pdo, $uid),
                'requests' => [],
                'notifications' => fetchUserNotifs($pdo, $uid),
            ]);
        }

        case 'reset_password': {
            $email = trim((string)($input['email'] ?? ''));
            $pass = (string)($input['password'] ?? '');
            if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($pass) < 8) {
                jsonOut(['ok' => false, 'error' => 'Valid email and 8+ character password required.'], 422);
            }
            $hash = password_hash($pass, PASSWORD_BCRYPT);
            $st = $pdo->prepare('UPDATE users SET password_hash = ? WHERE email = ?');
            $st->execute([$hash, $email]);
            if ($st->rowCount() === 0) {
                jsonOut(['ok' => false, 'error' => 'No account found with that email.'], 404);
            }
            jsonOut(['ok' => true]);
        }

        case 'logout': {
            unset($_SESSION['user_id']);
            jsonOut(['ok' => true]);
        }

        case 'rescue_create': {
            $uid = requireUserId();
            $problem = trim((string)($input['problem_type'] ?? 'Flat tire'));
            $vehicleType = trim((string)($input['vehicle_type'] ?? 'Car'));
            $vehicleId = !empty($input['vehicle_id']) ? (int)$input['vehicle_id'] : null;
            $location = trim((string)($input['location_text'] ?? ''));
            $landmark = trim((string)($input['landmark'] ?? ''));
            $phone = trim((string)($input['contact_phone'] ?? ''));
            $payment = trim((string)($input['payment_method'] ?? 'Cash'));
            $estimate = (float)($input['estimated_amount'] ?? 350);
            $notes = trim((string)($input['notes'] ?? ''));

            // Transaction: find nearest available technician, insert request, lock technician, notify user
            $pdo->beginTransaction();
            $tech = $pdo->query(
                'SELECT t.tech_id, t.shop_id, t.full_name, s.shop_name
                 FROM technicians t
                 INNER JOIN shops s ON s.shop_id = t.shop_id
                 WHERE t.is_available = 1
                 ORDER BY s.km_distance ASC, t.tech_id ASC
                 LIMIT 1
                 FOR UPDATE'
            )->fetch();

            if (!$tech) {
                $tech = $pdo->query(
                    'SELECT t.tech_id, t.shop_id, t.full_name, s.shop_name
                     FROM technicians t
                     INNER JOIN shops s ON s.shop_id = t.shop_id
                     ORDER BY s.km_distance ASC, t.tech_id ASC
                     LIMIT 1'
                )->fetch();
            }

            $code = 'WA-' . random_int(1000, 9999);
            $st = $pdo->prepare(
                'INSERT INTO service_requests
                 (request_code, request_kind, user_id, vehicle_id, shop_id, tech_id, problem_type,
                  vehicle_type, tire_count, location_text, landmark, contact_phone, payment_method,
                  estimated_amount, status, stage, notes)
                 VALUES (?, "rescue", ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, "active", "Assigned", ?)'
            );
            $st->execute([
                $code, $uid, $vehicleId, $tech['shop_id'], $tech['tech_id'], $problem,
                $vehicleType, $location, $landmark, $phone, $payment, $estimate, $notes
            ]);
            $reqId = (int)$pdo->lastInsertId();

            $uTech = $pdo->prepare('UPDATE technicians SET is_available = 0 WHERE tech_id = ?');
            $uTech->execute([$tech['tech_id']]);

            $nSt = $pdo->prepare(
                'INSERT INTO notifications (user_id, request_id, title, message, target_hash)
                 VALUES (?, ?, ?, ?, ?)'
            );
            $nSt->execute([
                $uid,
                $reqId,
                'Rescue request assigned',
                "{$code}: {$tech['full_name']} ({$tech['shop_name']}) is assigned.",
                '#bookings'
            ]);

            $pdo->commit();
            jsonOut([
                'ok' => true,
                'request_id' => $reqId,
                'requests' => fetchUserRequests($pdo, $uid),
                'notifications' => fetchUserNotifs($pdo, $uid),
            ]);
        }

        case 'booking_create': {
            $uid = requireUserId();
            $shopId = (int)($input['shop_id'] ?? 0);
            $serviceId = (int)($input['service_id'] ?? 0);
            $vehicleId = !empty($input['vehicle_id']) ? (int)$input['vehicle_id'] : null;
            $vehicleType = trim((string)($input['vehicle_type'] ?? 'Car'));
            $tires = (int)($input['tire_count'] ?? 1);
            $location = trim((string)($input['location_text'] ?? ''));
            $landmark = trim((string)($input['landmark'] ?? ''));
            $phone = trim((string)($input['contact_phone'] ?? ''));
            $date = trim((string)($input['scheduled_date'] ?? ''));
            $slot = trim((string)($input['slot_label'] ?? ''));
            $payment = trim((string)($input['payment_method'] ?? 'Cash'));
            $notes = trim((string)($input['notes'] ?? ''));

            $svcSt = $pdo->prepare('SELECT price_php, service_name FROM shop_services WHERE service_id = ? AND shop_id = ?');
            $svcSt->execute([$serviceId, $shopId]);
            $svc = $svcSt->fetch();
            if (!$svc) {
                jsonOut(['ok' => false, 'error' => 'Selected service not found for this shop.'], 422);
            }

            $techSt = $pdo->prepare('SELECT tech_id FROM technicians WHERE shop_id = ? LIMIT 1');
            $techSt->execute([$shopId]);
            $tech = $techSt->fetch();

            $estimate = (float)$svc['price_php'] * $tires;
            $code = 'HS-' . random_int(1000, 9999);

            $pdo->beginTransaction();
            $st = $pdo->prepare(
                'INSERT INTO service_requests
                 (request_code, request_kind, user_id, vehicle_id, shop_id, tech_id, service_id,
                  vehicle_type, tire_count, location_text, landmark, contact_phone, scheduled_date,
                  slot_label, payment_method, estimated_amount, status, stage, notes)
                 VALUES (?, "home_service", ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, "active", "Confirmed", ?)'
            );
            $st->execute([
                $code, $uid, $vehicleId, $shopId, $tech['tech_id'] ?? null, $serviceId,
                $vehicleType, $tires, $location, $landmark, $phone, $date,
                $slot, $payment, $estimate, $notes
            ]);
            $reqId = (int)$pdo->lastInsertId();

            $nSt = $pdo->prepare(
                'INSERT INTO notifications (user_id, request_id, title, message, target_hash)
                 VALUES (?, ?, ?, ?, ?)'
            );
            $nSt->execute([
                $uid,
                $reqId,
                'Home service booked',
                "{$code}: {$svc['service_name']} scheduled on {$date} ({$slot}).",
                '#bookings'
            ]);
            $pdo->commit();

            jsonOut([
                'ok' => true,
                'request_id' => $reqId,
                'requests' => fetchUserRequests($pdo, $uid),
                'notifications' => fetchUserNotifs($pdo, $uid),
            ]);
        }

        case 'request_update': {
            $uid = requireUserId();
            $reqId = (int)($input['request_id'] ?? 0);
            $status = trim((string)($input['status'] ?? ''));
            $stage = trim((string)($input['stage'] ?? ''));

            $pdo->beginTransaction();
            $curSt = $pdo->prepare('SELECT tech_id FROM service_requests WHERE request_id = ? AND user_id = ?');
            $curSt->execute([$reqId, $uid]);
            $cur = $curSt->fetch();
            if (!$cur) {
                $pdo->rollBack();
                jsonOut(['ok' => false, 'error' => 'Request not found.'], 404);
            }

            $uSt = $pdo->prepare('UPDATE service_requests SET status = ?, stage = ? WHERE request_id = ? AND user_id = ?');
            $uSt->execute([$status, $stage, $reqId, $uid]);

            if (in_array($status, ['completed', 'cancelled'], true) && !empty($cur['tech_id'])) {
                $tSt = $pdo->prepare('UPDATE technicians SET is_available = 1 WHERE tech_id = ?');
                $tSt->execute([$cur['tech_id']]);
            }
            $pdo->commit();

            jsonOut([
                'ok' => true,
                'requests' => fetchUserRequests($pdo, $uid),
            ]);
        }

        case 'request_delete': {
            $uid = requireUserId();
            $reqId = (int)($input['request_id'] ?? 0);
            $st = $pdo->prepare('DELETE FROM service_requests WHERE request_id = ? AND user_id = ?');
            $st->execute([$reqId, $uid]);
            jsonOut(['ok' => true, 'requests' => fetchUserRequests($pdo, $uid)]);
        }

        case 'review_create': {
            $uid = requireUserId();
            $reqId = (int)($input['request_id'] ?? 0);
            $rating = (int)($input['rating'] ?? 5);
            $comment = trim((string)($input['comment_text'] ?? ''));

            $rSt = $pdo->prepare('SELECT shop_id FROM service_requests WHERE request_id = ? AND user_id = ?');
            $rSt->execute([$reqId, $uid]);
            $req = $rSt->fetch();
            if (!$req) {
                jsonOut(['ok' => false, 'error' => 'Request not found.'], 404);
            }

            $pdo->beginTransaction();
            $ins = $pdo->prepare('INSERT INTO reviews (request_id, user_id, shop_id, rating, comment_text) VALUES (?, ?, ?, ?, ?)');
            $ins->execute([$reqId, $uid, $req['shop_id'], $rating, $comment]);
            $pdo->commit();

            jsonOut([
                'ok' => true,
                'shops' => fetchShopCatalog($pdo),
                'requests' => fetchUserRequests($pdo, $uid),
            ]);
        }

        case 'vehicle_add': {
            $uid = requireUserId();
            $label = trim((string)($input['label'] ?? ''));
            $type = trim((string)($input['vehicle_type'] ?? 'Car'));
            $plate = trim((string)($input['plate_number'] ?? ''));
            if ($label === '' || $plate === '') {
                jsonOut(['ok' => false, 'error' => 'Vehicle label and plate number are required.'], 422);
            }
            $st = $pdo->prepare('INSERT INTO vehicles (user_id, label, vehicle_type, plate_number) VALUES (?, ?, ?, ?)');
            $st->execute([$uid, $label, $type, $plate]);
            jsonOut(['ok' => true, 'user' => fetchUserPayload($pdo, $uid)]);
        }

        case 'vehicle_delete': {
            $uid = requireUserId();
            $vid = (int)($input['vehicle_id'] ?? 0);
            $st = $pdo->prepare('DELETE FROM vehicles WHERE vehicle_id = ? AND user_id = ?');
            $st->execute([$vid, $uid]);
            jsonOut(['ok' => true, 'user' => fetchUserPayload($pdo, $uid)]);
        }

        case 'profile_update': {
            $uid = requireUserId();
            $name = trim((string)($input['full_name'] ?? ''));
            $phone = trim((string)($input['phone'] ?? ''));
            $emerg = trim((string)($input['emergency_contact'] ?? ''));
            $st = $pdo->prepare('UPDATE users SET full_name = ?, phone = ?, emergency_contact = ? WHERE user_id = ?');
            $st->execute([$name, $phone, $emerg, $uid]);
            jsonOut(['ok' => true, 'user' => fetchUserPayload($pdo, $uid)]);
        }

        case 'notif_read': {
            $uid = requireUserId();
            $nid = !empty($input['notif_id']) ? (int)$input['notif_id'] : null;
            if ($nid) {
                $st = $pdo->prepare('UPDATE notifications SET is_read = 1 WHERE notif_id = ? AND user_id = ?');
                $st->execute([$nid, $uid]);
            } else {
                $st = $pdo->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?');
                $st->execute([$uid]);
            }
            jsonOut(['ok' => true, 'notifications' => fetchUserNotifs($pdo, $uid)]);
        }

        default:
            jsonOut(['ok' => false, 'error' => 'Unknown API action.'], 400);
    }
} catch (PDOException $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    jsonOut(['ok' => false, 'error' => $e->getMessage()], 400);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    jsonOut(['ok' => false, 'error' => $e->getMessage()], 500);
}
