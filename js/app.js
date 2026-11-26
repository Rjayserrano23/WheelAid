/* WheelAid web app: full-stack MySQL + PHP integration with local preview fallback.
   Depends on js/data.js (SHOPS, SHOP_DATA, SLOTS, RESCUE_RATES).
   Screens are routed by URL hash: #login, #register, #home, #rescue, #service, #bookings, #profile */

(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const VIEWS = ['login', 'register', 'home', 'rescue', 'service', 'bookings', 'profile'];
  const AUTH_VIEWS = ['login', 'register'];
  const TITLES = {
    login: 'Log in',
    register: 'Register',
    home: 'Home',
    rescue: 'Request rescue',
    service: 'Home service',
    bookings: 'Activity',
    profile: 'Profile'
  };

  const KEYS = {
    theme: 'wheelaid_theme',
    users: 'wheelaid_users',
    session: 'wheelaid_session',
    bookings: 'wheelaid_bookings',
    notifs: 'wheelaid_notifs',
    reviews: 'wheelaid_reviews'
  };

  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const RULES = {
    required: i => i.value.trim() !== '',
    phone: i => i.value.replace(/\D/g, '').length >= 10,
    file: i => i.files.length > 0,
    email: i => EMAIL.test(i.value.trim()),
    min8: i => i.value.length >= 8,
    match: i => i.value !== '' && i.value === $('#reg-password').value,
    checked: i => i.checked
  };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  /* ----- Backend API client (MySQL via PHP PDO) ----- */
  let backendOnline = false;
  let dbUser = null;
  let dbRequests = [];
  let dbNotifs = [];

  const api = async (action, payload = null) => {
    const opts = payload !== null
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
      : { method: 'GET' };
    const res = await fetch(`api/index.php?action=${encodeURIComponent(action)}`, opts);
    const data = await res.json();
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  };

  const mapBackendUser = u => u ? ({
    user_id: u.user_id,
    name: u.full_name,
    email: u.email,
    phone: u.phone,
    emergency: u.emergency_contact || '',
    licenseVerified: Boolean(Number(u.license_verified ?? 1)),
    vehicles: (u.vehicles || []).map(v => ({
      id: String(v.vehicle_id),
      vehicle_id: Number(v.vehicle_id),
      label: v.label,
      type: v.vehicle_type,
      plate: v.plate_number
    }))
  }) : null;

  const mapBackendRequest = r => ({
    request_id: Number(r.request_id),
    id: r.request_code,
    kind: r.request_kind === 'home_service' ? 'service' : 'rescue',
    problem: r.problem_type || 'Flat tire',
    service: r.service_name ? `${r.service_name} · ${r.tire_count} tire${r.tire_count > 1 ? 's' : ''}` : 'Service',
    vehicle: r.vehicle_type,
    location: r.location_text,
    landmark: r.landmark || '',
    phone: r.contact_phone,
    when: r.scheduled_date ? `${r.scheduled_date} · ${r.slot_label}` : '',
    payment: r.payment_method,
    estimate: Number(r.estimated_amount),
    shopIndex: Math.max(0, SHOPS.findIndex(s => s.shop_id === Number(r.shop_id))),
    shopId: Number(r.shop_id),
    shopName: r.shop_name,
    shopPhone: r.shop_phone,
    tech: r.tech_name ? {
      name: r.tech_name,
      vehicle: r.tech_vehicle || 'Service Van',
      plate: r.tech_plate || 'WLA 101'
    } : null,
    status: r.status,
    stage: r.stage,
    stepIndex: r.status === 'completed' ? 3 : (r.stage === 'On the way' ? 2 : (r.stage === 'Assigned' ? 1 : 0)),
    statusText: r.status === 'completed' ? 'Service completed.' : `${r.stage} · ${r.shop_name}`,
    reviewed: Boolean(r.review_id),
    ratingGiven: r.rating_given ? Number(r.rating_given) : null,
    chat: r.tech_name ? [{ from: 'tech', text: `Hi! ${r.tech_name} here. I received your request ${r.request_code}.` }] : []
  });

  const mapBackendNotif = n => ({
    id: String(n.notif_id),
    notif_id: Number(n.notif_id),
    title: n.title,
    body: n.message,
    time: n.created_at,
    read: Boolean(Number(n.is_read)),
    href: n.target_hash || '#bookings'
  });

  const syncShopsFromBackend = list => {
    if (!Array.isArray(list) || !list.length) return;
    SHOPS.length = 0;
    SHOP_DATA.length = 0;
    list.forEach((s, idx) => {
      SHOPS.push({
        id: idx,
        shop_id: Number(s.shop_id),
        x: Number(s.map_x),
        y: Number(s.map_y),
        route: s.route_points,
        name: s.shop_name,
        km: String(Number(s.km_distance).toFixed(1)),
        rating: String(Number(s.avg_rating).toFixed(1)),
        open: Boolean(Number(s.is_open)),
        open24: Boolean(Number(s.is_24h)),
        hours: s.hours_label,
        address: s.address,
        phone: s.phone,
        tech: s.technicians?.[0] ? {
          name: s.technicians[0].full_name,
          plate: s.technicians[0].plate_number,
          vehicle: s.technicians[0].service_vehicle
        } : { name: 'Assigned Tech', plate: 'WLA 001', vehicle: 'Service Van' }
      });
      SHOP_DATA.push({
        shop_id: Number(s.shop_id),
        name: s.shop_name,
        rating: Number(s.avg_rating),
        count: Number(s.review_count),
        km: Number(s.km_distance),
        rec: Boolean(Number(s.is_recommended)),
        closed: Number(s.closed_weekday),
        services: (s.services || []).map(sv => [
          sv.service_name,
          Number(sv.price_php),
          Number(sv.duration_mins),
          sv.icon_key || 'i-tire',
          Number(sv.service_id)
        ]),
        comments: (s.reviews || []).map(r => [r.full_name, Number(r.rating), r.comment_text])
      });
    });
  };

  /* ----- Local storage helpers (used in offline fallback mode) ----- */
  const readJSON = (storage, key, fallback) => {
    try {
      const raw = storage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };
  const writeJSON = (storage, key, val) => {
    try { storage.setItem(key, JSON.stringify(val)); } catch {}
  };

  const seedUsers = () => {
    let users = readJSON(localStorage, KEYS.users, null);
    if (!Array.isArray(users) || !users.length) {
      users = [{
        name: 'Xen',
        email: 'xen@wheelaid.ph',
        phone: '0917 555 0199',
        password: 'password123',
        emergency: 'Ana (0917 555 0188)',
        licenseVerified: true,
        vehicles: [
          { id: 'v1', label: '2021 Toyota Vios', plate: 'ABC 4821', type: 'Car' },
          { id: 'v2', label: 'Honda Click 125i', plate: '902 KLP', type: 'Motorcycle' }
        ]
      }];
      writeJSON(localStorage, KEYS.users, users);
    }
    return users;
  };

  const getUsers = () => seedUsers();
  const saveUsers = users => writeJSON(localStorage, KEYS.users, users);
  const getSessionEmail = () =>
    localStorage.getItem(KEYS.session) || sessionStorage.getItem(KEYS.session) || '';
  const setSessionEmail = (email, remember) => {
    localStorage.removeItem(KEYS.session);
    sessionStorage.removeItem(KEYS.session);
    if (!email) return;
    (remember ? localStorage : sessionStorage).setItem(KEYS.session, email);
  };

  const getCurrentUser = () => {
    if (backendOnline) return dbUser;
    const email = getSessionEmail().toLowerCase();
    if (!email) return null;
    return getUsers().find(u => u.email.toLowerCase() === email) || null;
  };

  const updateCurrentUserLocal = patch => {
    const users = getUsers();
    const email = getSessionEmail().toLowerCase();
    const idx = users.findIndex(u => u.email.toLowerCase() === email);
    if (idx === -1) return null;
    users[idx] = { ...users[idx], ...patch };
    saveUsers(users);
    return users[idx];
  };

  /* ----- Local reviews merge (offline fallback) ----- */
  const applyStoredReviews = () => {
    const extra = readJSON(localStorage, KEYS.reviews, {});
    Object.entries(extra).forEach(([shopIdx, list]) => {
      const shop = SHOP_DATA[+shopIdx];
      if (!shop || !Array.isArray(list)) return;
      list.forEach(rev => {
        if (!shop.comments.some(c => c[0] === rev[0] && c[2] === rev[2])) {
          shop.comments.unshift(rev);
          const total = shop.rating * shop.count + rev[1];
          shop.count += 1;
          shop.rating = +(total / shop.count).toFixed(1);
        }
      });
    });
  };
  applyStoredReviews();

  /* ----- Theme ----- */
  const root = document.documentElement;
  const savedTheme = localStorage.getItem(KEYS.theme);
  if (savedTheme === 'light' || savedTheme === 'dark') root.dataset.theme = savedTheme;

  const isDark = () => root.dataset.theme
    ? root.dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches;

  const syncTheme = () => {
    const label = isDark() ? 'Light mode' : 'Dark mode';
    $('#theme').textContent = label;
    $('#profile-theme').textContent = label;
    $('#home-theme').setAttribute('aria-label', `Switch to ${label.toLowerCase()}`);
  };
  const toggleTheme = () => {
    const next = isDark() ? 'light' : 'dark';
    root.dataset.theme = next;
    localStorage.setItem(KEYS.theme, next);
    syncTheme();
  };
  $('#theme').addEventListener('click', toggleTheme);
  $('#home-theme').addEventListener('click', toggleTheme);
  $('#profile-theme').addEventListener('click', toggleTheme);
  syncTheme();

  /* ----- Toast + user display ----- */
  let toastTimer;
  const toast = msg => {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2900);
  };

  const syncUserUI = () => {
    const user = getCurrentUser();
    const first = (user?.name || 'Xen').trim().split(/\s+/)[0];
    $$('[data-name]').forEach(el => { el.textContent = first; });
    const initial = first[0].toUpperCase();
    $('#avatar').textContent = initial;
    $('#profile-avatar').textContent = initial;
    $('#profile-display-name').textContent = user?.name || 'Xen';
    $('#profile-display-email').textContent = user?.email || '';
    $('#license-badge').textContent = user?.licenseVerified ? 'License verified' : 'Pending verification';

    if (user) {
      if ($('#rescue-phone') && !$('#rescue-phone').value) $('#rescue-phone').value = user.phone || '';
      if ($('#svc-phone') && !$('#svc-phone').value) $('#svc-phone').value = user.phone || '';
    }
  };

  /* ----- Modals ----- */
  const openModal = id => {
    const modal = $('#' + id);
    if (!modal) return;
    modal.hidden = false;
    const focusable = modal.querySelector('input, button, textarea, a');
    if (focusable) focusable.focus();
  };
  const closeModal = id => {
    const modal = $('#' + id);
    if (modal) modal.hidden = true;
  };
  $$('[data-close]').forEach(btn => btn.addEventListener('click', () => closeModal(btn.dataset.close)));
  $$('.modal').forEach(modal => modal.addEventListener('click', e => {
    if (e.target === modal) modal.hidden = true;
  }));
  addEventListener('keydown', e => {
    if (e.key === 'Escape') $$('.modal:not([hidden])').forEach(m => { m.hidden = true; });
  });

  /* ----- Notifications ----- */
  const getNotifs = () => {
    if (backendOnline) return dbNotifs;
    let list = readJSON(localStorage, KEYS.notifs, null);
    if (!Array.isArray(list)) {
      list = [{
        id: 'n-welcome',
        title: 'Welcome to WheelAid',
        body: 'Save your vehicle in Profile for faster roadside rescue and home service bookings.',
        time: 'Just now',
        read: false,
        href: '#profile'
      }];
      writeJSON(localStorage, KEYS.notifs, list);
    }
    return list;
  };

  const pushLocalNotif = (title, body, href = '#bookings') => {
    if (backendOnline) return;
    const list = getNotifs();
    list.unshift({
      id: 'n-' + Date.now(),
      title,
      body,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      read: false,
      href
    });
    writeJSON(localStorage, KEYS.notifs, list.slice(0, 20));
    syncNotifBadge();
  };

  const syncNotifBadge = () => {
    const unread = getNotifs().filter(n => !n.read).length;
    $('#notif-dot').hidden = unread === 0;
    $('#notif-btn').setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');
  };

  const renderNotifs = () => {
    const list = getNotifs();
    const box = $('#notif-list');
    if (!list.length) {
      box.innerHTML = '<p class="modal-sub" style="text-align:center;margin:16px 0">No notifications yet.</p>';
      return;
    }
    box.innerHTML = list.map(n => `
      <button type="button" class="notif-item${n.read ? '' : ' unread'}" data-nid="${esc(n.id)}" data-href="${esc(n.href)}">
        <strong>${esc(n.title)}</strong>
        <p>${esc(n.body)}</p>
        <small>${esc(n.time)}</small>
      </button>`).join('');
  };

  $('#notif-btn').addEventListener('click', () => {
    renderNotifs();
    openModal('notif-modal');
  });
  $('#notif-read-all').addEventListener('click', async () => {
    if (backendOnline) {
      const res = await api('notif_read', {});
      dbNotifs = res.notifications.map(mapBackendNotif);
    } else {
      writeJSON(localStorage, KEYS.notifs, getNotifs().map(n => ({ ...n, read: true })));
    }
    renderNotifs();
    syncNotifBadge();
  });
  $('#notif-list').addEventListener('click', async e => {
    const item = e.target.closest('[data-nid]');
    if (!item) return;
    if (backendOnline) {
      const res = await api('notif_read', { notif_id: Number(item.dataset.nid) });
      dbNotifs = res.notifications.map(mapBackendNotif);
    } else {
      writeJSON(localStorage, KEYS.notifs, getNotifs().map(n => n.id === item.dataset.nid ? { ...n, read: true } : n));
    }
    syncNotifBadge();
    closeModal('notif-modal');
    if (item.dataset.href) location.hash = item.dataset.href;
  });

  /* ----- Call modal ----- */
  let activeCallNumber = '';
  const openCallModal = (title, sub, phone) => {
    activeCallNumber = phone;
    $('#call-title').textContent = title;
    $('#call-sub').textContent = sub;
    $('#call-number').textContent = phone;
    $('#call-tel').href = 'tel:' + phone.replace(/\s+/g, '');
    openModal('call-modal');
  };
  $('#call-copy').addEventListener('click', () => {
    if (!activeCallNumber) return;
    navigator.clipboard?.writeText(activeCallNumber)
      .then(() => toast('Phone number copied.'))
      .catch(() => toast(activeCallNumber));
  });

  /* ----- Map & Shop Search / Filter ----- */
  const pins = $('#pins');
  const routeLine = $('#route-line');
  const routeCasing = $('#route-casing');
  const routeInfo = $('#route-info');
  const directionsBtn = $('#directions');
  let selected = 0;
  let mapFilter = 'all';
  let mapQuery = '';
  let preselectedShop = null;

  const showRoute = on => {
    [routeLine, routeCasing].forEach(el => el.toggleAttribute('hidden', !on));
    routeInfo.hidden = !on;
    directionsBtn.textContent = on ? 'Hide route' : 'Directions';
    if (!on) return;
    const s = SHOPS[selected];
    if (!s) return;
    [routeLine, routeCasing].forEach(el => el.setAttribute('points', s.route));
    routeInfo.textContent = `Route: ${s.km} km · about ${Math.max(2, Math.round(Number(s.km) * 3 + 1))} min by car`;
  };

  const selectShop = i => {
    const s = SHOPS[i];
    if (!s) return;
    selected = i;
    showRoute(true);
    $$('.pin', pins).forEach(p => p.classList.toggle('on', +p.dataset.i === i));
    $('#shop-name').textContent = s.name;
    $('#shop-rating').textContent = '★ ' + s.rating;
    $('#shop-status').textContent = `${s.km} km away · ${s.open ? 'Open now' : 'Closed'}`;
    $('#shop-address').textContent = s.address;
    $('#shop-hours').textContent = s.hours;
    $('#shop-phone').textContent = s.phone;
    $('#shop').hidden = false;
  };

  const renderMapPins = () => {
    const q = mapQuery.trim().toLowerCase();
    // Show top 12 closest shops on the sample SVG map so pins remain clear, or all matching search
    const pool = q ? SHOPS : SHOPS.slice(0, 12);
    const visible = pool.filter(s => {
      if (mapFilter === 'open' && !s.open) return false;
      if (mapFilter === '24h' && !s.open24) return false;
      if (q && !s.name.toLowerCase().includes(q) && !s.address.toLowerCase().includes(q)) return false;
      return true;
    });

    pins.innerHTML = visible.map(s =>
      `<g class="pin${s.open ? '' : ' closed'}${s.id === selected ? ' on' : ''}" data-i="${s.id}" tabindex="0" role="button" aria-label="${esc(s.name)}, ${s.km} km" transform="translate(${s.x} ${s.y}) scale(1.4)">` +
      `<path d="M0 0C-9-11-14-17-14-24a14 14 0 0 1 28 0c0 7-5 13-14 24z"/><circle cy="-24" r="5" fill="#fff"/></g>`
    ).join('');

    $('#map-tag').textContent = visible.length
      ? `${visible.length} shop${visible.length > 1 ? 's' : ''} shown · tap a pin`
      : 'No shops match your filter';

    if (!visible.some(s => s.id === selected)) {
      showRoute(false);
      $('#shop').hidden = true;
      if (visible.length) selectShop(visible[0].id);
    }
  };

  $('#shop-search').addEventListener('input', e => {
    mapQuery = e.target.value;
    renderMapPins();
  });
  $('#map-filter').addEventListener('click', e => {
    const btn = e.target.closest('.chipbtn');
    if (!btn) return;
    mapFilter = btn.dataset.filter;
    $$('#map-filter .chipbtn').forEach(b => b.classList.toggle('on', b === btn));
    renderMapPins();
  });
  directionsBtn.addEventListener('click', () => showRoute(routeLine.hasAttribute('hidden')));
  $('#shop-call').addEventListener('click', () => {
    const s = SHOPS[selected];
    if (s) openCallModal(`Call ${s.name}`, s.hours, s.phone);
  });
  $('#shop-book').addEventListener('click', () => {
    preselectedShop = selected;
    location.hash = '#service';
  });
  pins.addEventListener('click', e => {
    const pin = e.target.closest('.pin');
    if (pin) selectShop(+pin.dataset.i);
  });
  pins.addEventListener('keydown', e => {
    const pin = e.target.closest('.pin');
    if (pin && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectShop(+pin.dataset.i); }
  });

  /* ----- Forms & Auth ----- */
  const validate = form => $$('[data-rule]', form).map(input => {
    const ok = RULES[input.dataset.rule](input);
    input.closest('.field').classList.toggle('invalid', !ok);
    return ok;
  }).every(Boolean);

  $('#f-login').addEventListener('submit', async e => {
    e.preventDefault();
    if (!validate(e.target)) return;
    const email = $('#login-email').value.trim();
    const password = $('#login-password').value;

    if (backendOnline) {
      try {
        const res = await api('login', { email, password });
        dbUser = mapBackendUser(res.user);
        dbRequests = res.requests.map(mapBackendRequest);
        dbNotifs = res.notifications.map(mapBackendNotif);
        syncUserUI();
        toast(`Welcome back, ${dbUser.name.split(/\s+/)[0]}!`);
        location.hash = '#home';
      } catch (err) {
        $('#login-password').closest('.field').classList.add('invalid');
        toast(err.message);
      }
      return;
    }

    const user = getUsers().find(u => u.email.toLowerCase() === email.toLowerCase());
    if (!user || user.password !== password) {
      $('#login-password').closest('.field').classList.add('invalid');
      toast('Incorrect email or password. Try "Use demo account".');
      return;
    }
    setSessionEmail(user.email, $('#login-remember').checked);
    syncUserUI();
    toast(`Welcome back, ${user.name.split(/\s+/)[0]}!`);
    location.hash = '#home';
  });

  $('#demo-login').addEventListener('click', async () => {
    if (backendOnline) {
      try {
        const res = await api('demo_login', {});
        dbUser = mapBackendUser(res.user);
        dbRequests = res.requests.map(mapBackendRequest);
        dbNotifs = res.notifications.map(mapBackendNotif);
        syncUserUI();
        toast(`Signed in as ${dbUser.name} (MySQL)`);
        location.hash = '#home';
      } catch (err) {
        toast(err.message);
      }
      return;
    }
    const demo = getUsers()[0];
    setSessionEmail(demo.email, true);
    syncUserUI();
    toast(`Signed in as ${demo.name}`);
    location.hash = '#home';
  });

  $('#f-register').addEventListener('submit', async e => {
    e.preventDefault();
    if (!validate(e.target)) return;
    const full_name = $('#reg-name').value.trim();
    const email = $('#reg-email').value.trim();
    const phone = $('#reg-phone').value.trim();
    const password = $('#reg-password').value;

    if (backendOnline) {
      try {
        const res = await api('register', { full_name, email, phone, password });
        dbUser = mapBackendUser(res.user);
        dbRequests = res.requests.map(mapBackendRequest);
        dbNotifs = res.notifications.map(mapBackendNotif);
        syncUserUI();
        toast('Account saved in MySQL!');
        location.hash = '#home';
      } catch (err) {
        toast(err.message);
      }
      return;
    }

    const users = getUsers();
    if (users.some(u => u.email.toLowerCase() === email.toLowerCase())) {
      $('#reg-email').closest('.field').classList.add('invalid');
      toast('An account with this email already exists.');
      return;
    }
    const newUser = {
      name: full_name, email, phone, password,
      emergency: '', licenseVerified: true, vehicles: []
    };
    users.push(newUser);
    saveUsers(users);
    setSessionEmail(newUser.email, true);
    syncUserUI();
    pushLocalNotif('Account created', 'Your driver’s license has been submitted and verified.', '#profile');
    toast('Account created!');
    location.hash = '#home';
  });

  $('#forgot-open').addEventListener('click', () => {
    $('#forgot-form').reset();
    $$('#forgot-form .invalid').forEach(el => el.classList.remove('invalid'));
    $('#forgot-email').value = $('#login-email').value.trim();
    openModal('forgot-modal');
  });

  $('#forgot-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (!validate(e.target)) return;
    const email = $('#forgot-email').value.trim();
    const password = $('#forgot-pass').value;

    if (backendOnline) {
      try {
        await api('reset_password', { email, password });
        $('#login-email').value = email;
        closeModal('forgot-modal');
        toast('Password updated in MySQL!');
      } catch (err) {
        toast(err.message);
      }
      return;
    }

    const users = getUsers();
    const idx = users.findIndex(u => u.email.toLowerCase() === email.toLowerCase());
    if (idx === -1) {
      $('#forgot-email').closest('.field').classList.add('invalid');
      toast('No account found for that email.');
      return;
    }
    users[idx].password = password;
    saveUsers(users);
    $('#login-email').value = email;
    closeModal('forgot-modal');
    toast('Password updated! You can log in now.');
  });

  $$('.eye').forEach(btn => btn.addEventListener('click', () => {
    const input = $('#' + btn.dataset.for);
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.classList.toggle('show', show);
    btn.setAttribute('aria-label', (show ? 'Hide' : 'Show') + ' password');
  }));

  /* ----- Image compression + Driver's license upload ----- */
  const readPhoto = file => new Promise(resolve => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        const scale = Math.min(1, 800 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  const licenseInput = $('#license-input');
  const licenseField = $('#license-field');
  const licenseDrop = $('#license-drop');
  const licensePreview = $('#license-preview');
  licenseInput.addEventListener('change', () => {
    const file = licenseInput.files[0];
    if (!file) return;
    readPhoto(file).then(src => {
      if (!src) { licenseInput.value = ''; return; }
      $('#license-img').src = src;
      licenseDrop.hidden = true;
      licensePreview.hidden = false;
      licenseField.classList.remove('invalid');
    });
  });
  $('#license-remove').addEventListener('click', () => {
    licenseInput.value = '';
    licenseDrop.hidden = false;
    licensePreview.hidden = true;
  });

  /* ----- Bookings & Requests Helpers ----- */
  const getBookings = () => backendOnline ? dbRequests : readJSON(localStorage, KEYS.bookings, []);
  const saveBookingsLocal = list => writeJSON(localStorage, KEYS.bookings, list);

  const syncHomeBanner = () => {
    const list = getBookings();
    const active = list.find(b => b.status === 'active');
    const banner = $('#active-banner');
    if (active) {
      banner.hidden = false;
      $('#banner-title').textContent = active.kind === 'rescue'
        ? `Rescue ${active.id} · ${active.problem}`
        : `Home service ${active.id} · ${active.shopName}`;
      $('#banner-sub').textContent = active.statusText || active.when || active.location;
      $('#banner-status').textContent = active.stage || 'In progress';
    } else {
      banner.hidden = true;
    }
    const count = list.length;
    $('#home-booking-count').textContent = count
      ? `${count} booking${count > 1 ? 's' : ''} · view status`
      : 'Track requests & history';
  };

  /* ----- Saved vehicles quick-select pills ----- */
  let selectedVehicleId = null;
  const renderSavedVehiclePills = (containerId, radioName, onPick) => {
    const box = $('#' + containerId);
    const vehicles = getCurrentUser()?.vehicles || [];
    selectedVehicleId = null;
    if (!vehicles.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = vehicles.map(v =>
      `<button type="button" class="chipbtn" data-vid="${esc(v.id)}" data-vtype="${esc(v.type)}">${esc(v.label)}</button>`
    ).join('');
    box.onclick = e => {
      const btn = e.target.closest('[data-vtype]');
      if (!btn) return;
      selectedVehicleId = btn.dataset.vid;
      const radio = $(`input[name="${radioName}"][value="${btn.dataset.vtype}"]`);
      if (radio) { radio.checked = true; onPick?.(); }
      $$('.chipbtn', box).forEach(b => b.classList.toggle('on', b === btn));
    };
  };

  /* ----- Rescue Request ----- */
  const MAX_PHOTOS = 3;
  const photosBox = $('#photos');
  const thumbs = $('#thumbs');
  const addPhoto = $('#add-photo');
  const photoInput = $('#photo-input');
  const rescueForm = $('#rescue-form');
  const rescueSent = $('#rescue-sent');
  let photos = [];
  const dispatchTimers = new Map();
  let activeRescueId = null;

  const clearDispatchTimers = id => {
    const timers = dispatchTimers.get(id);
    if (timers) {
      timers.forEach(clearTimeout);
      dispatchTimers.delete(id);
    }
  };

  const updateRescueEst = () => {
    const prob = $('input[name="problem"]:checked', rescueForm)?.value || 'Flat tire';
    const veh = $('input[name="vehicle"]:checked', rescueForm)?.value || 'Car';
    const est = Math.round((RESCUE_RATES.problem[prob] || 350) * (RESCUE_RATES.vehicleMultiplier[veh] || 1));
    $('#rescue-est').textContent = `Estimated call-out & repair: ₱${est} · ${prob} (${veh})`;
    return est;
  };
  rescueForm.addEventListener('change', updateRescueEst);

  const renderPhotos = () => {
    $$('.thumb', thumbs).forEach(el => el.remove());
    photos.forEach((src, i) => {
      const item = document.createElement('div');
      item.className = 'thumb';
      item.innerHTML = `<img src="${src}" alt="Problem photo ${i + 1}"><button type="button" data-i="${i}" aria-label="Remove photo ${i + 1}"><svg class="ic"><use href="#i-x"/></svg></button>`;
      thumbs.insertBefore(item, addPhoto);
    });
    addPhoto.hidden = photos.length >= MAX_PHOTOS;
  };
  photoInput.addEventListener('change', () => {
    const files = [...photoInput.files].filter(f => f.type.startsWith('image/')).slice(0, MAX_PHOTOS - photos.length);
    photoInput.value = '';
    Promise.all(files.map(readPhoto)).then(list => {
      list.filter(Boolean).forEach(src => { if (photos.length < MAX_PHOTOS) photos.push(src); });
      renderPhotos();
    });
  });
  thumbs.addEventListener('click', e => {
    const btn = e.target.closest('button[data-i]');
    if (!btn) return;
    photos.splice(+btn.dataset.i, 1);
    renderPhotos();
  });
  $$('input[name="problem"]').forEach(radio => radio.addEventListener('change', () => {
    photosBox.hidden = $('input[name="problem"]:checked').value !== 'Other';
  }));

  $('#rescue-gps').addEventListener('click', () => {
    const fillSample = msg => {
      $('#rescue-address').value = '14.5995° N, 120.9842° E · Rizal Ave, San Jose';
      $('#rescue-address').closest('.field').classList.remove('invalid');
      $('#rescue-loc-title').textContent = 'GPS location locked';
      $('#rescue-loc-sub').textContent = msg;
      toast('Location detected.');
    };
    if (!navigator.geolocation) { fillSample('Sample GPS coordinates applied'); return; }
    toast('Detecting GPS location…');
    navigator.geolocation.getCurrentPosition(
      pos => {
        $('#rescue-address').value = `GPS (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`;
        $('#rescue-address').closest('.field').classList.remove('invalid');
        $('#rescue-loc-title').textContent = 'Live GPS location';
        $('#rescue-loc-sub').textContent = `Accuracy ~${Math.round(pos.coords.accuracy)}m`;
        toast('GPS location locked.');
      },
      () => fillSample('Sample GPS coordinates applied (location access unavailable)'),
      { timeout: 3500 }
    );
  });

  const renderRescueTracker = booking => {
    activeRescueId = booking.id;
    const steps = $$('#rescue-steps li');
    const eta = $('#rescue-eta');
    const techCard = $('#tech-card');
    $('#rescue-id').textContent = `Request ID ${booking.id} · ${booking.payment}`;
    $('#rescue-summary').textContent = `${booking.problem} · ${booking.vehicle} · Est. ₱${booking.estimate}`;
    const stepIndex = booking.stepIndex ?? 0;
    steps.forEach((li, i) => li.classList.toggle('done', i <= stepIndex));
    eta.textContent = booking.statusText || 'Looking for the nearest technician…';

    if (stepIndex >= 1 && booking.tech) {
      techCard.hidden = false;
      $('#tech-avatar').textContent = booking.tech.name[0];
      $('#tech-name').textContent = `${booking.tech.name} · ${booking.shopName}`;
      $('#tech-meta').textContent = `${booking.tech.vehicle} (${booking.tech.plate})`;
      $('#rescue-complete').hidden = booking.status !== 'active';
    } else {
      techCard.hidden = true;
      $('#rescue-complete').hidden = true;
    }
    rescueForm.hidden = true;
    rescueSent.hidden = false;
  };

  const resetRescue = () => {
    activeRescueId = null;
    rescueForm.reset();
    const user = getCurrentUser();
    if (user?.phone) $('#rescue-phone').value = user.phone;
    photos = [];
    photosBox.hidden = true;
    renderPhotos();
    renderSavedVehiclePills('rescue-saved-vehicles', 'vehicle', updateRescueEst);
    updateRescueEst();
    rescueForm.hidden = false;
    rescueSent.hidden = true;
  };

  rescueForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!validate(rescueForm)) return;
    const data = new FormData(rescueForm);
    const est = updateRescueEst();

    if (backendOnline) {
      try {
        const res = await api('rescue_create', {
          problem_type: data.get('problem'),
          vehicle_type: data.get('vehicle'),
          vehicle_id: selectedVehicleId ? Number(selectedVehicleId) : null,
          location_text: data.get('location').trim(),
          landmark: data.get('landmark').trim(),
          contact_phone: data.get('phone').trim(),
          payment_method: data.get('rescue-pay'),
          estimated_amount: est,
          notes: data.get('notes').trim()
        });
        dbRequests = res.requests.map(mapBackendRequest);
        dbNotifs = res.notifications.map(mapBackendNotif);
        syncHomeBanner();
        syncNotifBadge();
        const created = dbRequests.find(r => r.request_id === Number(res.request_id)) || dbRequests[0];
        renderRescueTracker(created);
        scrollTo(0, 0);
        toast('Rescue request saved to MySQL!');

        dispatchTimers.set(created.id, [
          setTimeout(async () => {
            try {
              const u = await api('request_update', {
                request_id: created.request_id,
                status: 'active',
                stage: 'On the way'
              });
              dbRequests = u.requests.map(mapBackendRequest);
              const latest = dbRequests.find(r => r.request_id === created.request_id);
              if (latest && activeRescueId === created.id) renderRescueTracker(latest);
              if (location.hash === '#bookings') renderBookings();
              syncHomeBanner();
            } catch {}
          }, 3500)
        ]);
      } catch (err) {
        toast(err.message);
      }
      return;
    }

    const assignedShop = SHOPS[0];
    const booking = {
      id: `WA-${Math.floor(1000 + Math.random() * 9000)}`,
      kind: 'rescue',
      problem: data.get('problem'),
      vehicle: data.get('vehicle'),
      location: data.get('location').trim(),
      landmark: data.get('landmark').trim(),
      phone: data.get('phone').trim(),
      payment: data.get('rescue-pay'),
      estimate: est,
      shopIndex: 0,
      shopName: assignedShop.name,
      shopPhone: assignedShop.phone,
      tech: assignedShop.tech,
      status: 'active',
      stage: 'Searching',
      stepIndex: 0,
      statusText: 'Looking for the nearest technician…',
      chat: [{ from: 'tech', text: `Hi! ${assignedShop.tech.name} here. I received your rescue request.` }],
      reviewed: false
    };
    const list = getBookings();
    list.unshift(booking);
    saveBookingsLocal(list);
    syncHomeBanner();
    renderRescueTracker(booking);
    scrollTo(0, 0);
    pushLocalNotif('Rescue request sent', `${booking.id}: Searching for a technician nearby.`, '#rescue');
  });

  $('#rescue-cancel').addEventListener('click', async () => {
    const b = getBookings().find(x => x.id === activeRescueId);
    if (b) {
      clearDispatchTimers(b.id);
      if (backendOnline) {
        const res = await api('request_update', { request_id: b.request_id, status: 'cancelled', stage: 'Cancelled' });
        dbRequests = res.requests.map(mapBackendRequest);
      } else {
        const list = getBookings().map(x => x.id === b.id ? { ...x, status: 'cancelled', stage: 'Cancelled' } : x);
        saveBookingsLocal(list);
      }
      syncHomeBanner();
    }
    resetRescue();
    toast('Rescue request cancelled.');
  });

  $('#rescue-complete').addEventListener('click', async () => {
    const b = getBookings().find(x => x.id === activeRescueId);
    if (!b) return;
    clearDispatchTimers(b.id);
    if (backendOnline) {
      const res = await api('request_update', { request_id: b.request_id, status: 'completed', stage: 'Completed' });
      dbRequests = res.requests.map(mapBackendRequest);
      const updated = dbRequests.find(x => x.request_id === b.request_id);
      if (updated) renderRescueTracker(updated);
    } else {
      const list = getBookings().map(x => x.id === b.id ? { ...x, status: 'completed', stepIndex: 3, stage: 'Completed', statusText: 'Service completed.' } : x);
      saveBookingsLocal(list);
      renderRescueTracker(list.find(x => x.id === b.id));
    }
    syncHomeBanner();
    toast('Marked completed! You can rate the service in Activity.');
  });

  $('#tech-call').addEventListener('click', () => {
    const booking = getBookings().find(b => b.id === activeRescueId);
    if (!booking) return;
    openCallModal(`Call ${booking.tech.name}`, `${booking.shopName} · ${booking.tech.plate}`, booking.shopPhone);
  });

  /* ----- In-app Chat Modal ----- */
  const renderChat = booking => {
    const log = $('#chat-log');
    log.innerHTML = (booking.chat || []).map(m =>
      `<div class="chat-msg ${m.from === 'me' ? 'me' : 'tech'}">${esc(m.text)}</div>`
    ).join('');
    log.scrollTop = log.scrollHeight;
  };
  $('#tech-chat').addEventListener('click', () => {
    const booking = getBookings().find(b => b.id === activeRescueId);
    if (!booking) return;
    $('#chat-title').textContent = `Chat with ${booking.tech.name}`;
    renderChat(booking);
    openModal('chat-modal');
  });
  $('#chat-form').addEventListener('submit', e => {
    e.preventDefault();
    const input = $('#chat-input');
    const text = input.value.trim();
    if (!text || !activeRescueId) return;
    const booking = getBookings().find(b => b.id === activeRescueId);
    if (!booking) return;
    booking.chat = [...(booking.chat || []), { from: 'me', text }];
    if (!backendOnline) saveBookingsLocal(getBookings());
    input.value = '';
    renderChat(booking);
    setTimeout(() => {
      booking.chat.push({ from: 'tech', text: 'Got it! Keeping an eye out for your landmark. See you shortly.' });
      if (!backendOnline) saveBookingsLocal(getBookings());
      if (!$('#chat-modal').hidden) renderChat(booking);
    }, 900);
  });

  /* ----- Home Service Booking ----- */
  const MAX_DAYS = 60;
  const svcForm = $('#service-form');
  const svcSent = $('#service-sent');
  const shopList = $('#shoplist');
  const svcList = $('#svclist');
  const calGrid = $('#cal-grid');
  const slotsEl = $('#slots');
  const fmt = (d, opts) => d.toLocaleDateString('en-US', opts);
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const maxDate = (() => { const d = startOfToday(); d.setDate(d.getDate() + MAX_DAYS); return d; })();
  const stars = r => `<span class="stars" style="--p:${(r / 5) * 100}%" role="img" aria-label="${r} out of 5">★★★★★</span>`;

  let sort = 'rec';
  let selShop = 0;
  let selDate = null;
  let viewMonth = startOfToday();
  let tires = 1;
  let activeServiceId = null;

  const sortedShops = () => {
    const list = SHOP_DATA.slice(0, 8).map((s, i) => ({ ...s, i }));
    const by = {
      near: (a, b) => a.km - b.km,
      rating: (a, b) => b.rating - a.rating,
      rec: (a, b) => (b.rec - a.rec) || (b.rating - a.rating)
    };
    return list.sort(by[sort]);
  };

  const renderShops = () => {
    shopList.innerHTML = sortedShops().map(s => `
      <div class="shopcard">
        <label class="sc-main">
          <input type="radio" name="shop" value="${s.i}"${s.i === selShop ? ' checked' : ''}>
          <span class="sc-top"><strong>${esc(s.name)}</strong>${s.rec ? '<em class="badge">Recommended</em>' : ''}</span>
          <span class="sc-meta">${stars(s.rating)} <b>${s.rating}</b> · ${s.count} reviews · ${s.km} km</span>
        </label>
        <button class="rv-toggle" type="button" aria-expanded="false">Read reviews (${s.comments.length})</button>
        <div class="reviews" hidden>${s.comments.map(([who, r, text]) =>
          `<div class="rv"><div class="rv-h"><b>${esc(who)}</b>${stars(r)}</div><p>${esc(text)}</p></div>`).join('')}</div>
      </div>`).join('');
  };

  const renderServices = () => {
    const shop = SHOP_DATA[selShop];
    if (!shop) return;
    svcList.innerHTML = shop.services.map(([name, price, mins, icon], i) =>
      `<label class="opt-card"><input type="radio" name="need" value="${i}"${i === 0 ? ' checked' : ''}>` +
      `<span><svg class="ic"><use href="#${icon}"/></svg><strong>${esc(name)}<small>About ${mins} min</small></strong><em class="price">₱${price}</em></span></label>`
    ).join('');
  };

  const dayOff = d => d < startOfToday() || d > maxDate || d.getDay() === (SHOP_DATA[selShop]?.closed ?? 0);
  const firstAvailableDate = () => {
    const d = startOfToday();
    while (dayOff(d) && d <= maxDate) d.setDate(d.getDate() + 1);
    return d;
  };
  const renderCalendar = () => {
    const shop = SHOP_DATA[selShop];
    if (!shop) return;
    const first = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
    const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const todayIso = iso(startOfToday());
    let html = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => `<span class="dow" aria-hidden="true">${d}</span>`).join('');
    html += '<span></span>'.repeat(first.getDay());
    for (let n = 1; n <= count; n++) {
      const d = new Date(first.getFullYear(), first.getMonth(), n);
      const isSel = !!selDate && iso(d) === iso(selDate);
      html += `<button type="button" class="day${iso(d) === todayIso ? ' today' : ''}" data-d="${iso(d)}" aria-pressed="${isSel}" ` +
        `aria-label="${fmt(d, { weekday: 'long', month: 'long', day: 'numeric' })}"${dayOff(d) ? ' disabled' : ''}>${n}</button>`;
    }
    calGrid.innerHTML = html;
    $('#cal-title').textContent = fmt(first, { month: 'long', year: 'numeric' });
    const t = startOfToday();
    $('#cal-prev').disabled = first <= new Date(t.getFullYear(), t.getMonth(), 1);
    $('#cal-next').disabled = first >= new Date(maxDate.getFullYear(), maxDate.getMonth(), 1);
    const closedName = fmt(new Date(2023, 0, 1 + shop.closed), { weekday: 'long' });
    $('#cal-hint').textContent = `${shop.name} is closed on ${closedName}s.`;
  };

  const renderSlots = () => {
    const isToday = !!selDate && iso(selDate) === iso(startOfToday());
    const hour = new Date().getHours();
    slotsEl.innerHTML = selDate ? SLOTS.map((s, i) => {
      const off = (isToday && hour >= s.start);
      return `<label class="slot"><input type="radio" name="slot" value="${i}"${off ? ' disabled' : ''}><span>${s.label}</span></label>`;
    }).join('') : '';
    const first = $('input[name="slot"]:not(:disabled)', slotsEl);
    if (first) first.checked = true;
    else slotsEl.innerHTML = '<p class="cal-hint" style="grid-column:1/-1">No times left on this day. Try another date.</p>';
    updateSummary();
  };

  const bookingSummary = () => {
    const shop = SHOP_DATA[selShop];
    const service = shop?.services[+$('input[name="need"]:checked', svcForm)?.value || 0] || ['Service', 250, 30, 'i-tire', 1];
    const slot = $('input[name="slot"]:checked', svcForm);
    return {
      shopId: shop?.shop_id ?? (selShop + 1),
      shop: shop?.name || 'Shop',
      serviceId: service[4] ?? 1,
      need: service[0],
      est: service[1] * tires,
      vehicle: $('input[name="svc-vehicle"]:checked', svcForm).value,
      payment: $('input[name="svc-pay"]:checked', svcForm).value,
      tireText: `${tires} tire${tires > 1 ? 's' : ''}`,
      slotLabel: slot ? SLOTS[+slot.value].label : '',
      dateIso: selDate ? iso(selDate) : '',
      when: slot && selDate ? `${fmt(selDate, { weekday: 'short', day: 'numeric', month: 'short' })} · ${SLOTS[+slot.value].label}` : 'No time selected'
    };
  };

  function updateSummary() {
    const s = bookingSummary();
    $('#book-sum').textContent = `${s.shop} · ${s.need} · ${s.when} · ${s.tireText} · Est. ₱${s.est}`;
  }

  const setTires = n => {
    tires = Math.min(4, Math.max(1, n));
    $('#tires-out').textContent = tires;
    $('#tires-minus').disabled = tires <= 1;
    $('#tires-plus').disabled = tires >= 4;
    updateSummary();
  };

  const chooseShop = i => {
    selShop = i;
    renderServices();
    if (!selDate || dayOff(selDate)) selDate = firstAvailableDate();
    viewMonth = new Date(selDate.getFullYear(), selDate.getMonth(), 1);
    renderCalendar();
    renderSlots();
  };

  const resetService = (shopIdx = 0) => {
    activeServiceId = null;
    svcForm.reset();
    const user = getCurrentUser();
    if (user?.phone) $('#svc-phone').value = user.phone;
    sort = 'rec';
    $$('#sortbar .chipbtn').forEach(b => b.classList.toggle('on', b.dataset.sort === sort));
    selDate = null;
    selShop = shopIdx;
    renderShops();
    chooseShop(shopIdx);
    setTires(1);
    renderSavedVehiclePills('svc-saved-vehicles', 'svc-vehicle', updateSummary);
    svcForm.hidden = false;
    svcSent.hidden = true;
  };

  $('#sortbar').addEventListener('click', e => {
    const btn = e.target.closest('.chipbtn');
    if (!btn) return;
    sort = btn.dataset.sort;
    $$('#sortbar .chipbtn').forEach(b => b.classList.toggle('on', b === btn));
    renderShops();
  });

  shopList.addEventListener('click', e => {
    const btn = e.target.closest('.rv-toggle');
    if (!btn) return;
    const panel = btn.nextElementSibling;
    panel.hidden = !panel.hidden;
    btn.setAttribute('aria-expanded', String(!panel.hidden));
    const total = SHOP_DATA[+btn.closest('.shopcard').querySelector('input').value].comments.length;
    btn.textContent = panel.hidden ? `Read reviews (${total})` : 'Hide reviews';
  });

  svcForm.addEventListener('change', e => {
    if (e.target.name === 'shop') chooseShop(+e.target.value); else updateSummary();
  });

  calGrid.addEventListener('click', e => {
    const btn = e.target.closest('.day');
    if (!btn || btn.disabled) return;
    selDate = new Date(btn.dataset.d + 'T00:00:00');
    renderCalendar();
    renderSlots();
  });

  const shiftMonth = n => { viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + n, 1); renderCalendar(); };
  $('#cal-prev').addEventListener('click', () => shiftMonth(-1));
  $('#cal-next').addEventListener('click', () => shiftMonth(1));
  $('#tires-minus').addEventListener('click', () => setTires(tires - 1));
  $('#tires-plus').addEventListener('click', () => setTires(tires + 1));
  $('#use-loc').addEventListener('click', () => {
    $('#svc-address').value = '123 Rizal St., Brgy. Uno, San Jose';
    $('#svc-address').closest('.field').classList.remove('invalid');
    toast('Current location filled.');
  });

  svcForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!validate(svcForm)) return;
    if (!$('input[name="slot"]:checked', svcForm)) { toast('Pick an available date and time.'); return; }
    const s = bookingSummary();
    const address = $('#svc-address').value.trim();
    const landmark = $('#svc-landmark').value.trim();
    const phone = $('#svc-phone').value.trim();
    const notes = $('#svc-notes').value.trim();

    let booking;
    if (backendOnline) {
      try {
        const res = await api('booking_create', {
          shop_id: s.shopId,
          service_id: s.serviceId,
          vehicle_id: selectedVehicleId ? Number(selectedVehicleId) : null,
          vehicle_type: s.vehicle,
          tire_count: tires,
          location_text: address,
          landmark,
          contact_phone: phone,
          scheduled_date: s.dateIso,
          slot_label: s.slotLabel,
          payment_method: s.payment,
          notes
        });
        dbRequests = res.requests.map(mapBackendRequest);
        dbNotifs = res.notifications.map(mapBackendNotif);
        booking = dbRequests.find(r => r.request_id === Number(res.request_id)) || dbRequests[0];
        syncNotifBadge();
        toast('Booking saved to MySQL!');
      } catch (err) {
        toast(err.message);
        return;
      }
    } else {
      booking = {
        id: `HS-${Math.floor(1000 + Math.random() * 9000)}`,
        kind: 'service',
        shopIndex: selShop,
        shopName: s.shop,
        service: `${s.need} · ${s.tireText}`,
        when: s.when,
        location: address,
        vehicle: s.vehicle,
        payment: s.payment,
        estimate: s.est,
        status: 'active',
        stage: 'Confirmed',
        statusText: `Scheduled for ${s.when}`,
        reviewed: false
      };
      const list = getBookings();
      list.unshift(booking);
      saveBookingsLocal(list);
      pushLocalNotif('Home service booked', `${booking.id} at ${booking.shopName} (${booking.when}).`, '#bookings');
    }

    activeServiceId = booking.id;
    syncHomeBanner();
    const steps = $$('#svc-steps li');
    $('#svc-id').textContent = `Booking ID ${booking.id}`;
    $('#r-shop').textContent = booking.shopName;
    $('#r-service').textContent = booking.service;
    $('#r-when').textContent = booking.when;
    $('#r-where').textContent = booking.location;
    $('#r-vehicle').textContent = booking.vehicle;
    $('#r-pay').textContent = booking.payment;
    $('#r-est').textContent = `₱${booking.estimate}`;
    steps.forEach((li, i) => li.classList.toggle('done', i <= 1));
    svcForm.hidden = true;
    svcSent.hidden = false;
    scrollTo(0, 0);
  });

  $('#svc-cancel').addEventListener('click', async () => {
    const b = getBookings().find(x => x.id === activeServiceId);
    if (b) {
      if (backendOnline) {
        const res = await api('request_update', { request_id: b.request_id, status: 'cancelled', stage: 'Cancelled' });
        dbRequests = res.requests.map(mapBackendRequest);
      } else {
        saveBookingsLocal(getBookings().map(x => x.id === b.id ? { ...x, status: 'cancelled', stage: 'Cancelled' } : x));
      }
      syncHomeBanner();
    }
    resetService();
    toast('Booking cancelled.');
  });

  /* ----- Activity / Bookings View + Reviews + Delete CRUD ----- */
  let bookingFilter = 'all';
  let reviewingId = null;
  let reviewStars = 5;

  const renderBookings = () => {
    const list = getBookings().filter(b => bookingFilter === 'all' || b.status === bookingFilter);
    const el = $('#booking-list');
    if (!list.length) {
      el.innerHTML = `
        <div class="empty-state">
          <strong>No ${bookingFilter === 'all' ? '' : bookingFilter + ' '}bookings yet</strong>
          <p>Request roadside rescue or schedule a home service to see it here.</p>
          <div class="shop-actions" style="margin-top:14px">
            <a class="btn" href="#rescue">Request rescue</a>
            <a class="btn ghost" href="#service">Home service</a>
          </div>
        </div>`;
      return;
    }

    el.innerHTML = list.map(b => {
      const badgeCls = b.status === 'active' ? 'active' : b.status === 'completed' ? 'ok' : 'off';
      const title = b.kind === 'rescue' ? `${b.problem} (${b.vehicle})` : `${b.service}`;
      const sub = b.kind === 'rescue' ? `Roadside Rescue · ${b.id}` : `Home Service · ${b.id}`;
      return `
        <article class="booking-card" data-bid="${esc(b.id)}">
          <div class="bk-head">
            <div>
              <div class="bk-type">${esc(sub)}</div>
              <h3 class="bk-title">${esc(title)}</h3>
            </div>
            <span class="status-badge ${badgeCls}">${esc(b.stage || b.status)}</span>
          </div>
          <div class="bk-meta">
            <span><b>Shop:</b> ${esc(b.shopName)}</span>
            <span><b>Location:</b> ${esc(b.location)}</span>
            ${b.when ? `<span><b>When:</b> ${esc(b.when)}</span>` : ''}
            <span><b>Total / Payment:</b> ₱${esc(b.estimate)} · ${esc(b.payment)}</span>
          </div>
          <div class="bk-actions">
            ${b.status === 'active' && b.kind === 'rescue' ? `<button class="btn inline-btn" data-act="track" type="button">Track live</button>` : ''}
            ${b.status === 'active' ? `<button class="btn ghost inline-btn" data-act="complete" type="button">Mark completed</button>` : ''}
            ${b.status === 'active' ? `<button class="btn ghost inline-btn" data-act="cancel" type="button">Cancel</button>` : ''}
            ${b.status === 'completed' && !b.reviewed ? `<button class="btn inline-btn" data-act="review" type="button">Rate &amp; review</button>` : ''}
            ${b.status === 'completed' && b.reviewed ? `<span class="status-badge ok">Reviewed ★ ${b.ratingGiven}</span>` : ''}
            ${b.status !== 'active' ? `<button class="btn ghost inline-btn" data-act="rebook" type="button">Book again</button>` : ''}
            ${b.status === 'cancelled' ? `<button class="btn ghost inline-btn" data-act="delete" type="button">Delete</button>` : ''}
          </div>
        </article>`;
    }).join('');
  };

  $('#booking-filter').addEventListener('click', e => {
    const btn = e.target.closest('.chipbtn');
    if (!btn) return;
    bookingFilter = btn.dataset.bf;
    $$('#booking-filter .chipbtn').forEach(b => b.classList.toggle('on', b === btn));
    renderBookings();
  });

  $('#booking-list').addEventListener('click', async e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.closest('[data-bid]').dataset.bid;
    const booking = getBookings().find(b => b.id === id);
    if (!booking) return;
    const act = btn.dataset.act;

    if (act === 'track') {
      location.hash = '#rescue';
      setTimeout(() => renderRescueTracker(booking), 0);
    } else if (act === 'complete') {
      clearDispatchTimers(id);
      if (backendOnline) {
        const res = await api('request_update', { request_id: booking.request_id, status: 'completed', stage: 'Completed' });
        dbRequests = res.requests.map(mapBackendRequest);
      } else {
        saveBookingsLocal(getBookings().map(x => x.id === id ? { ...x, status: 'completed', stepIndex: 3, stage: 'Completed', statusText: 'Service completed.' } : x));
      }
      syncHomeBanner();
      renderBookings();
      toast('Service marked completed.');
    } else if (act === 'cancel') {
      clearDispatchTimers(id);
      if (backendOnline) {
        const res = await api('request_update', { request_id: booking.request_id, status: 'cancelled', stage: 'Cancelled' });
        dbRequests = res.requests.map(mapBackendRequest);
      } else {
        saveBookingsLocal(getBookings().map(x => x.id === id ? { ...x, status: 'cancelled', stage: 'Cancelled', statusText: 'Cancelled by user.' } : x));
      }
      syncHomeBanner();
      renderBookings();
      toast('Booking cancelled.');
    } else if (act === 'delete') {
      if (backendOnline) {
        const res = await api('request_delete', { request_id: booking.request_id });
        dbRequests = res.requests.map(mapBackendRequest);
      } else {
        saveBookingsLocal(getBookings().filter(x => x.id !== id));
      }
      syncHomeBanner();
      renderBookings();
      toast('Cancelled record deleted.');
    } else if (act === 'rebook') {
      if (booking.kind === 'rescue') location.hash = '#rescue';
      else { preselectedShop = booking.shopIndex ?? 0; location.hash = '#service'; }
    } else if (act === 'review') {
      reviewingId = id;
      reviewStars = 5;
      syncStarPicker();
      $('#review-shop-name').textContent = `How was ${booking.shopName}?`;
      $('#review-text').value = '';
      $('#review-text').closest('.field').classList.remove('invalid');
      openModal('review-modal');
    }
  });

  const syncStarPicker = () => {
    $$('#star-picker button').forEach(b => b.classList.toggle('on', +b.dataset.star <= reviewStars));
  };
  $('#star-picker').addEventListener('click', e => {
    const btn = e.target.closest('[data-star]');
    if (!btn) return;
    reviewStars = +btn.dataset.star;
    syncStarPicker();
  });
  $('#review-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (!validate(e.target) || !reviewingId) return;
    const booking = getBookings().find(b => b.id === reviewingId);
    if (!booking) return;
    const comment = $('#review-text').value.trim();

    if (backendOnline) {
      try {
        const res = await api('review_create', {
          request_id: booking.request_id,
          rating: reviewStars,
          comment_text: comment
        });
        syncShopsFromBackend(res.shops);
        dbRequests = res.requests.map(mapBackendRequest);
        closeModal('review-modal');
        renderBookings();
        toast('Review saved! Database trigger updated shop rating.');
      } catch (err) {
        toast(err.message);
      }
      return;
    }

    const user = getCurrentUser();
    const who = (user?.name || 'Xen').split(/\s+/)[0] + '.';
    const shopIdx = booking.shopIndex ?? 0;
    const rev = [who, reviewStars, comment];
    const stored = readJSON(localStorage, KEYS.reviews, {});
    stored[shopIdx] = stored[shopIdx] || [];
    stored[shopIdx].unshift(rev);
    writeJSON(localStorage, KEYS.reviews, stored);
    const shop = SHOP_DATA[shopIdx];
    if (shop) {
      shop.comments.unshift(rev);
      const total = shop.rating * shop.count + reviewStars;
      shop.count += 1;
      shop.rating = +(total / shop.count).toFixed(1);
    }
    saveBookingsLocal(getBookings().map(x => x.id === reviewingId ? { ...x, reviewed: true, ratingGiven: reviewStars } : x));
    closeModal('review-modal');
    renderBookings();
    toast('Thank you for your review!');
  });

  /* ----- Profile & Saved Vehicles ----- */
  const renderProfile = () => {
    const user = getCurrentUser();
    if (!user) return;
    syncUserUI();
    $('#prof-name').value = user.name || '';
    $('#prof-phone').value = user.phone || '';
    $('#prof-emergency').value = user.emergency || '';

    const vList = $('#vehicle-list');
    const vehicles = user.vehicles || [];
    vList.innerHTML = vehicles.length
      ? vehicles.map(v => `
          <div class="veh-item" data-vid="${esc(v.id)}">
            <div><strong>${esc(v.label)}</strong><small>${esc(v.type)}${v.plate ? ' · ' + esc(v.plate) : ''}</small></div>
            <button class="link-btn" type="button" data-del-veh="${esc(v.id)}">Remove</button>
          </div>`).join('')
      : '<p class="cal-hint" style="margin:0">No saved vehicles yet. Add one below for quicker requests.</p>';
  };

  $('#profile-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (!validate(e.target)) return;
    const full_name = $('#prof-name').value.trim();
    const phone = $('#prof-phone').value.trim();
    const emergency_contact = $('#prof-emergency').value.trim();

    if (backendOnline) {
      try {
        const res = await api('profile_update', { full_name, phone, emergency_contact });
        dbUser = mapBackendUser(res.user);
      } catch (err) {
        toast(err.message);
        return;
      }
    } else {
      updateCurrentUserLocal({ name: full_name, phone, emergency: emergency_contact });
    }
    syncUserUI();
    toast('Profile updated.');
  });

  $('#vehicle-form').addEventListener('submit', async e => {
    e.preventDefault();
    const label = $('#veh-label').value.trim();
    const plate = $('#veh-plate').value.trim();
    const type = $('#veh-type').value;
    if (!label || !plate) { toast('Enter both vehicle name and plate number.'); return; }

    if (backendOnline) {
      try {
        const res = await api('vehicle_add', { label, vehicle_type: type, plate_number: plate });
        dbUser = mapBackendUser(res.user);
      } catch (err) {
        toast(err.message);
        return;
      }
    } else {
      const user = getCurrentUser();
      const vehicles = [...(user?.vehicles || []), { id: 'v-' + Date.now(), label, plate, type }];
      updateCurrentUserLocal({ vehicles });
    }
    $('#veh-label').value = '';
    $('#veh-plate').value = '';
    renderProfile();
    toast('Vehicle added.');
  });

  $('#vehicle-list').addEventListener('click', async e => {
    const btn = e.target.closest('[data-del-veh]');
    if (!btn) return;
    if (backendOnline) {
      const res = await api('vehicle_delete', { vehicle_id: Number(btn.dataset.delVeh) });
      dbUser = mapBackendUser(res.user);
    } else {
      const user = getCurrentUser();
      const vehicles = (user?.vehicles || []).filter(v => v.id !== btn.dataset.delVeh);
      updateCurrentUserLocal({ vehicles });
    }
    renderProfile();
    toast('Vehicle removed.');
  });

  $('#logout-btn').addEventListener('click', async () => {
    if (backendOnline) {
      try { await api('logout', {}); } catch {}
      dbUser = null;
      dbRequests = [];
      dbNotifs = [];
    } else {
      setSessionEmail('', false);
    }
    toast('Logged out.');
    location.hash = '#login';
  });

  /* ----- Bottom tabs navigation ----- */
  $('#tab-shops').addEventListener('click', () => {
    if (location.hash !== '#home') location.hash = '#home';
    setTimeout(() => $('#map').scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
  });

  /* ----- Router (hash based + auth guard) ----- */
  function route() {
    const hash = location.hash.slice(1);
    let view = VIEWS.includes(hash) ? hash : (getCurrentUser() ? 'home' : 'login');

    if (!AUTH_VIEWS.includes(view) && !getCurrentUser()) {
      view = 'login';
      if (location.hash !== '#login') history.replaceState(null, '', '#login');
    }

    $('#auth').hidden = !AUTH_VIEWS.includes(view);
    $('#app-tabs').hidden = !['home', 'bookings', 'profile'].includes(view);
    $$('[data-view]').forEach(el => { el.hidden = el.dataset.view !== view; });
    $$('[data-tab]').forEach(el => {
      const active = el.dataset.tab === view;
      el.classList.toggle('on', active);
      el.setAttribute('aria-current', active ? 'page' : 'false');
    });
    $$('.invalid').forEach(el => el.classList.remove('invalid'));

    if (view === 'home') {
      syncUserUI();
      syncHomeBanner();
      syncNotifBadge();
      renderMapPins();
    } else if (view === 'rescue') {
      resetRescue();
    } else if (view === 'service') {
      const idx = preselectedShop !== null ? preselectedShop : 0;
      preselectedShop = null;
      resetService(idx);
    } else if (view === 'bookings') {
      renderBookings();
    } else if (view === 'profile') {
      renderProfile();
    }

    document.title = 'WheelAid – ' + (TITLES[view] || 'Home');
    scrollTo(0, 0);
  }

  /* ----- Boot: try MySQL backend first, then route ----- */
  (async () => {
    if (location.protocol !== 'file:') {
      try {
        const boot = await api('bootstrap');
        backendOnline = true;
        syncShopsFromBackend(boot.shops);
        dbUser = mapBackendUser(boot.user);
        dbRequests = (boot.requests || []).map(mapBackendRequest);
        dbNotifs = (boot.notifications || []).map(mapBackendNotif);
      } catch {
        backendOnline = false;
      }
    }
    addEventListener('hashchange', route);
    route();
  })();
})();
