export type Trip = {
  id: string;
  city: string;
  country: string;
  start: string; // ISO date
  nights: number;
  colors: [string, string];
  flight: { code: string; from: string; to: string; departs: string; seat: string; gate: string };
  hotel: string;
  confirmation: string;
  guide: string;
  itinerary: { time: string; title: string; note?: string }[];
};

export const trips: Trip[] = [
  {
    id: 'lisbon',
    city: 'Lisbon',
    country: 'Portugal',
    start: '2027-01-14',
    nights: 5,
    colors: ['#F2A65A', '#C8553D'],
    flight: { code: 'WF 214', from: 'LHR', to: 'LIS', departs: '07:40', seat: '14A', gate: 'B32' },
    hotel: 'Casa do Largo, Alfama',
    confirmation: 'K7Q2ZP',
    guide: 'lisbon',
    itinerary: [
      { time: '10:30', title: 'Land at Humberto Delgado', note: 'Metro red line to Alameda' },
      { time: '13:00', title: 'Check in, Casa do Largo' },
      { time: '16:00', title: 'Tram 28 to Graça' },
      { time: '20:00', title: 'Dinner in Bairro Alto', note: 'Table for two, booked' },
    ],
  },
  {
    id: 'kyoto',
    city: 'Kyoto',
    country: 'Japan',
    start: '2027-03-28',
    nights: 9,
    colors: ['#E8A0BF', '#7A4D8C'],
    flight: { code: 'WF 7', from: 'SFO', to: 'KIX', departs: '11:05', seat: '31K', gate: 'G94' },
    hotel: 'Ryokan Shiraume',
    confirmation: 'HX44MB',
    guide: 'kyoto',
    itinerary: [
      { time: '06:00', title: 'Fushimi Inari before the crowds' },
      { time: '11:00', title: 'Nishiki Market' },
      { time: '15:30', title: 'Philosopher’s Path', note: 'Cherry blossom forecast: peak' },
    ],
  },
  {
    id: 'reykjavik',
    city: 'Reykjavík',
    country: 'Iceland',
    start: '2027-06-20',
    nights: 4,
    colors: ['#7FD1C7', '#2C5F8A'],
    flight: { code: 'WF 88', from: 'JFK', to: 'KEF', departs: '20:15', seat: '3C', gate: 'A7' },
    hotel: 'Harbour Loft',
    confirmation: 'R9TT3W',
    guide: 'reykjavik',
    itinerary: [
      { time: '09:00', title: 'Golden Circle tour pickup' },
      { time: '23:30', title: 'Midnight sun walk on the harbour' },
    ],
  },
];

export const tripById = (id: string) => trips.find((trip) => trip.id === id);

export type Guide = { slug: string; city: string; blurb: string; url: string; colors: [string, string] };

export const guides: Guide[] = [
  { slug: 'lisbon', city: 'Lisbon', blurb: 'Hills, trams and custard tarts', url: 'https://en.wikipedia.org/wiki/Lisbon', colors: ['#F2A65A', '#C8553D'] },
  { slug: 'kyoto', city: 'Kyoto', blurb: 'Temples, gardens and tea houses', url: 'https://en.wikipedia.org/wiki/Kyoto', colors: ['#E8A0BF', '#7A4D8C'] },
  { slug: 'reykjavik', city: 'Reykjavík', blurb: 'Harbour walks and hot pools', url: 'https://en.wikipedia.org/wiki/Reykjav%C3%ADk', colors: ['#7FD1C7', '#2C5F8A'] },
  { slug: 'mexico-city', city: 'Mexico City', blurb: 'Markets, murals and mezcal', url: 'https://en.wikipedia.org/wiki/Mexico_City', colors: ['#F6C453', '#2F8F5B'] },
];
