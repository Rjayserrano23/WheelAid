/* Sample & seed data for the WheelAid web app.
   Stored/merged with localStorage state in js/app.js. */

// Map pins (x/y are positions on the 600 x 400 sample map, route is the drawn path from "you")
const SHOPS = [
  {
    id: 0,
    x: 190,
    y: 150,
    route: '290,215 290,200 190,200 190,150',
    name: 'Rivera Vulcanizing',
    km: '0.8',
    rating: '4.8',
    open: true,
    open24: false,
    hours: 'Open until 8 PM',
    address: '123 Sample St., San Jose',
    phone: '0917 555 0101',
    tech: { name: 'Marco Rivera', plate: 'ABC 1234', vehicle: 'Service Van' }
  },
  {
    id: 1,
    x: 420,
    y: 125,
    route: '290,215 290,200 290,110 420,110 420,125',
    name: 'Quick Fix Tire Shop',
    km: '1.4',
    rating: '4.5',
    open: true,
    open24: false,
    hours: 'Open until 6 PM',
    address: '45 Sample Ave., San Jose',
    phone: '0917 555 0102',
    tech: { name: 'Danilo Cruz', plate: 'XYZ 4589', vehicle: 'Rescue Motorcycle' }
  },
  {
    id: 2,
    x: 480,
    y: 255,
    route: '290,215 290,200 440,200 440,255 480,255',
    name: 'Dela Cruz Auto & Tire',
    km: '2.1',
    rating: '4.3',
    open: true,
    open24: true,
    hours: 'Open 24 hours',
    address: '8 Sample Rd., San Jose',
    phone: '0917 555 0103',
    tech: { name: 'Ramon Dela Cruz', plate: 'NGA 9012', vehicle: 'Mobile Workshop' }
  },
  {
    id: 3,
    x: 115,
    y: 310,
    route: '290,215 290,300 115,300 115,310',
    name: 'Santos Tire Care',
    km: '3.0',
    rating: '4.6',
    open: false,
    open24: false,
    hours: 'Closed · Opens 8 AM',
    address: '72 Mabini St., San Jose',
    phone: '0917 555 0104',
    tech: { name: 'Joel Santos', plate: 'KLP 3321', vehicle: 'Service Pickup' }
  }
];

// Shop details, services: [name, price per tire (PHP), minutes, icon];
// comments: [name, stars, text]; closed = weekday (0 = Sunday)
const SHOP_DATA = [
  {
    name: 'Rivera Vulcanizing',
    rating: 4.8,
    count: 126,
    km: 0.8,
    rec: true,
    closed: 0,
    services: [
      ['Puncture repair', 250, 30, 'i-tire'],
      ['Tire replacement', 600, 45, 'i-wrench'],
      ['Air pressure check', 50, 15, 'i-wind'],
      ['Full tire check-up', 350, 40, 'i-check']
    ],
    comments: [
      ['Maria S.', 5, 'Came on time and fixed my flat in under 30 minutes.'],
      ['Jon D.', 5, 'Fair price and very polite. I will book again.']
    ]
  },
  {
    name: 'Quick Fix Tire Shop',
    rating: 4.5,
    count: 84,
    km: 1.4,
    rec: false,
    closed: 0,
    services: [
      ['Puncture repair', 220, 30, 'i-tire'],
      ['Tire replacement', 580, 50, 'i-wrench'],
      ['Air pressure check', 40, 15, 'i-wind']
    ],
    comments: [
      ['Ana P.', 4, 'Quick service. Arrived a little late but called ahead.'],
      ['Rey T.', 5, 'Good work and clear explanation of the problem.']
    ]
  },
  {
    name: 'Dela Cruz Auto & Tire',
    rating: 4.3,
    count: 57,
    km: 2.1,
    rec: false,
    closed: 6,
    services: [
      ['Puncture repair', 270, 35, 'i-tire'],
      ['Tire replacement', 620, 50, 'i-wrench'],
      ['Full tire check-up', 380, 45, 'i-check']
    ],
    comments: [
      ['Lito M.', 4, 'Reliable, but a bit pricey compared with others.'],
      ['Grace L.', 4, 'Neat work. The technician checked all four tires.']
    ]
  },
  {
    name: 'Santos Tire Care',
    rating: 4.6,
    count: 39,
    km: 3.0,
    rec: false,
    closed: 3,
    services: [
      ['Puncture repair', 240, 30, 'i-tire'],
      ['Air pressure check', 45, 15, 'i-wind'],
      ['Full tire check-up', 330, 40, 'i-check']
    ],
    comments: [
      ['Carl B.', 5, 'Very friendly and explained how to avoid future flats.'],
      ['Mia R.', 4, 'Good value. Booking was easy.']
    ]
  }
];

// Time slots offered each day
const SLOTS = [
  { label: '8–10 AM', start: 8 },
  { label: '10 AM–12 PM', start: 10 },
  { label: '1–3 PM', start: 13 },
  { label: '3–5 PM', start: 15 },
  { label: '5–7 PM', start: 17 }
];

// Base rescue pricing (PHP) by problem and vehicle multiplier
const RESCUE_RATES = {
  problem: {
    'Flat tire': 350,
    'Tire blowout': 550,
    'Won’t hold air': 300,
    'Other': 400
  },
  vehicleMultiplier: {
    'Motorcycle': 0.75,
    'Car': 1,
    'Van / SUV': 1.25,
    'Truck': 1.6
  }
};
