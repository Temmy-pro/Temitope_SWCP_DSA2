export const events = [
  {
    id: 'lagos-tech-meetup',
    title: 'Lagos Tech Meetup',
    city: 'Lagos',
    venue: 'Civic Centre',
    date: '2027-06-15T17:00:00Z',
    status: 'PUBLISHED',
    published: true,
    organizerId: 'organizer-1',
    tiers: [
      { id: 'lagos-general', eventId: 'lagos-tech-meetup', name: 'General', priceCents: 50000, capacity: 100, sold: 12 },
      { id: 'lagos-vip', eventId: 'lagos-tech-meetup', name: 'VIP', priceCents: 250000, capacity: 20, sold: 20 },
    ],
  },
  {
    id: 'abuja-jazz-night',
    title: 'Abuja Jazz Night',
    city: 'Abuja',
    venue: 'The Jazz Garden',
    date: '2027-07-03T19:30:00Z',
    status: 'PUBLISHED',
    published: true,
    organizerId: 'organizer-2',
    tiers: [
      { id: 'abuja-standard', eventId: 'abuja-jazz-night', name: 'Standard', priceCents: 80000, capacity: 80, sold: 31 },
      { id: 'abuja-front-row', eventId: 'abuja-jazz-night', name: 'Front Row', priceCents: 180000, capacity: 30, sold: 5 },
    ],
  },
  {
    id: 'ibadan-art-festival',
    title: 'Ibadan Art & Food Festival',
    city: 'Ibadan',
    venue: 'Cultural Centre',
    date: '2027-08-21T12:00:00Z',
    status: 'PUBLISHED',
    published: true,
    organizerId: 'organizer-3',
    tiers: [
      { id: 'ibadan-entry', eventId: 'ibadan-art-festival', name: 'Entry', priceCents: 30000, capacity: 150, sold: 40 },
    ],
  },
  {
    id: 'port-harcourt-comedy',
    title: 'Port Harcourt Comedy Live',
    city: 'Port Harcourt',
    venue: 'Rivers Hall',
    date: '2027-09-11T20:00:00Z',
    status: 'PUBLISHED',
    published: true,
    organizerId: 'organizer-4',
    tiers: [
      { id: 'ph-general', eventId: 'port-harcourt-comedy', name: 'General', priceCents: 120000, capacity: 60, sold: 60 },
    ],
  },
];

export const bookings = new Map();
