const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

const seededMovieTitles = [
  'Skyline Heist',
  'Midnight Expressway',
  'Monsoon Melody',
  'The Last Orbit',
  'Code Red Chennai',
  'Laughing Lane',
  'Velvet Verdict',
  'Harbor Lights',
  'Quantum Cafe',
  'The Mango House',
];

const seededTheaterNames = [
  'PVR Phoenix Luxe',
  'Sathyam Heritage',
  'INOX Marina Mall',
  'AGS Cinemas T Nagar',
  'Escape Express Avenue',
  'PVR Orion Bengaluru',
  'INOX Garuda Bengaluru',
  'PVR Jio World Drive Mumbai',
  'Regal Colaba Mumbai',
  'PVR Forum Hyderabad',
  'AMB Gachibowli Hyderabad',
  'PVR Select Citywalk Delhi',
  'Delite Cinema Delhi',
];

const demoEmails = ['demo@movieticket.test', 'admin@movieticket.test'];
const demoPassword = 'SecurePass123!';

function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

function showDate(dayOffset, hour, minute) {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, minute, 0, 0);
  return date;
}

function generateSeats(rows = 8, seatsPerRow = 12) {
  const seats = [];
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  for (let rowIndex = 0; rowIndex < rows; rowIndex += 1) {
    const row = letters[rowIndex];
    const seatType = rowIndex >= rows - 1 ? 'RECLINER' : rowIndex >= rows - 3 ? 'PREMIUM' : 'STANDARD';

    for (let column = 1; column <= seatsPerRow; column += 1) {
      seats.push({
        row,
        column,
        seatNumber: `${row}${column}`,
        seatType,
      });
    }
  }

  return seats;
}

function calculatePrice(basePrice, seatType) {
  const multipliers = {
    STANDARD: 1,
    PREMIUM: 1.5,
    RECLINER: 2,
    VIP: 2.5,
  };
  return Math.round(basePrice * (multipliers[seatType] || 1));
}

async function clearSeededData() {
  const seededMovies = await prisma.movie.findMany({
    where: { title: { in: seededMovieTitles } },
    select: { id: true },
  });
  const seededTheaters = await prisma.theater.findMany({
    where: { name: { in: seededTheaterNames } },
    select: { id: true },
  });
  const seededUsers = await prisma.user.findMany({
    where: { email: { in: demoEmails } },
    select: { id: true },
  });

  const movieIds = seededMovies.map((movie) => movie.id);
  const theaterIds = seededTheaters.map((theater) => theater.id);
  const userIds = seededUsers.map((user) => user.id);

  const screens = await prisma.screen.findMany({
    where: { theaterId: { in: theaterIds } },
    select: { id: true },
  });
  const screenIds = screens.map((screen) => screen.id);

  const shows = await prisma.show.findMany({
    where: {
      OR: [
        { movieId: { in: movieIds } },
        { screenId: { in: screenIds } },
      ],
    },
    select: { id: true },
  });
  const showIds = shows.map((show) => show.id);

  const bookings = await prisma.booking.findMany({
    where: {
      OR: [
        { userId: { in: userIds } },
        { showId: { in: showIds } },
        { idempotencyKey: { startsWith: 'seed-' } },
      ],
    },
    select: { id: true },
  });
  const bookingIds = bookings.map((booking) => booking.id);

  await prisma.payment.deleteMany({ where: { bookingId: { in: bookingIds } } });
  await prisma.bookingSeat.deleteMany({ where: { bookingId: { in: bookingIds } } });
  await prisma.booking.deleteMany({ where: { id: { in: bookingIds } } });
  await prisma.showSeat.deleteMany({ where: { showId: { in: showIds } } });
  await prisma.show.deleteMany({ where: { id: { in: showIds } } });
  await prisma.seat.deleteMany({ where: { screenId: { in: screenIds } } });
  await prisma.screen.deleteMany({ where: { id: { in: screenIds } } });
  await prisma.theater.deleteMany({ where: { id: { in: theaterIds } } });
  await prisma.castMember.deleteMany({ where: { movieId: { in: movieIds } } });
  await prisma.favoriteMovie.deleteMany({
    where: {
      OR: [
        { userId: { in: userIds } },
        { movieId: { in: movieIds } },
      ],
    },
  });
  await prisma.movie.deleteMany({ where: { id: { in: movieIds } } });
  await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.deviceToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.analyticsEvent.deleteMany({ where: { metadata: { path: ['seed'], equals: true } } });
}

async function createUsers() {
  const passwordHash = await bcrypt.hash(demoPassword, 10);

  const demoUser = await prisma.user.create({
    data: {
      email: 'demo@movieticket.test',
      phone: '+919876540001',
      passwordHash,
      firstName: 'Demo',
      lastName: 'Customer',
      isEmailVerified: true,
      role: 'USER',
    },
  });

  const adminUser = await prisma.user.create({
    data: {
      email: 'admin@movieticket.test',
      phone: '+919876540002',
      passwordHash,
      firstName: 'Admin',
      lastName: 'Manager',
      isEmailVerified: true,
      role: 'ADMIN',
    },
  });

  return { demoUser, adminUser };
}

async function createMovies() {
  const movies = [
    {
      title: 'Skyline Heist',
      description: 'A sharp crew plans one impossible robbery across the city skyline during a festival night.',
      duration: 142,
      language: ['English', 'Tamil'],
      genres: ['Action', 'Thriller'],
      rating: 8.7,
      totalRatings: 18420,
      posterUrl: 'https://images.unsplash.com/photo-1440404653325-ab127d49abc1?auto=format&fit=crop&w=900&q=80',
      cast: [
        { name: 'Arjun Dev', role: 'actor', character: 'Vikram' },
        { name: 'Maya Srinivasan', role: 'actor', character: 'Nila' },
      ],
    },
    {
      title: 'Midnight Expressway',
      description: 'Two strangers share a midnight cab ride that turns into a race against a citywide conspiracy.',
      duration: 128,
      language: ['Hindi', 'English'],
      genres: ['Crime', 'Drama'],
      rating: 8.1,
      totalRatings: 12780,
      posterUrl: 'https://images.unsplash.com/photo-1505686994434-e3cc5abf1330?auto=format&fit=crop&w=900&q=80',
      cast: [
        { name: 'Kabir Anand', role: 'actor', character: 'Raghav' },
        { name: 'Ira Kapoor', role: 'actor', character: 'Meera' },
      ],
    },
    {
      title: 'Monsoon Melody',
      description: 'A composer returns home for one rainy season and finds the song she was afraid to finish.',
      duration: 116,
      language: ['Tamil'],
      genres: ['Romance', 'Music'],
      rating: 7.9,
      totalRatings: 9320,
      posterUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=80',
      cast: [
        { name: 'Rhea Menon', role: 'actor', character: 'Ananya' },
        { name: 'Vishal Rao', role: 'actor', character: 'Karthik' },
      ],
    },
    {
      title: 'The Last Orbit',
      description: 'On the final mission of a failing space station, one engineer must choose who gets home.',
      duration: 151,
      language: ['English'],
      genres: ['Sci-Fi', 'Adventure'],
      rating: 8.9,
      totalRatings: 21400,
      posterUrl: 'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?auto=format&fit=crop&w=900&q=80',
      cast: [
        { name: 'Elena Markov', role: 'actor', character: 'Dr. Vale' },
        { name: 'Noah Pierce', role: 'actor', character: 'Commander Holt' },
      ],
    },
    {
      title: 'Code Red Chennai',
      description: 'A cybercrime unit tracks a blackout threat through Chennai before the city goes dark.',
      duration: 134,
      language: ['Tamil', 'Telugu'],
      genres: ['Tech Thriller'],
      rating: 8.3,
      totalRatings: 14670,
      posterUrl: 'https://images.unsplash.com/photo-1519608487953-e999c86e7455?auto=format&fit=crop&w=900&q=80',
      cast: [
        { name: 'Naren Iyer', role: 'actor', character: 'ACP Surya' },
        { name: 'Leela Thomas', role: 'actor', character: 'Aditi' },
      ],
    },
    {
      title: 'Laughing Lane',
      description: 'A stand-up comic and a wedding planner collide through five chaotic ceremonies.',
      duration: 108,
      language: ['Hindi'],
      genres: ['Comedy'],
      rating: 7.4,
      totalRatings: 6840,
      posterUrl: 'https://images.unsplash.com/photo-1527224538127-2104bb71c51b?auto=format&fit=crop&w=900&q=80',
      cast: [
        { name: 'Zoya Qureshi', role: 'actor', character: 'Sana' },
        { name: 'Rohan Batra', role: 'actor', character: 'Aman' },
      ],
    },
    {
      title: 'Velvet Verdict',
      description: 'A principled judge reopens a celebrity trial after one lost cassette changes the case.',
      duration: 139,
      language: ['Tamil', 'Hindi'],
      genres: ['Courtroom', 'Mystery'],
      rating: 8.5,
      totalRatings: 11980,
      posterUrl: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=900&q=80',
      cast: [
        { name: 'Meera Krishnan', role: 'actor', character: 'Justice Devika' },
        { name: 'Adil Varma', role: 'actor', character: 'Armaan Sethi' },
      ],
    },
    {
      title: 'Harbor Lights',
      description: 'A lighthouse keeper and a marine biologist uncover a family secret beneath a stormy coast.',
      duration: 124,
      language: ['Malayalam', 'Tamil'],
      genres: ['Drama', 'Adventure'],
      rating: 8.0,
      totalRatings: 8760,
      posterUrl: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=900&q=80',
      cast: [
        { name: 'Devika Nair', role: 'actor', character: 'Asha' },
        { name: 'Mathew Jose', role: 'actor', character: 'Benoy' },
      ],
    },
    {
      title: 'Quantum Cafe',
      description: 'Three college friends accidentally build a time loop inside their favorite coffee shop.',
      duration: 112,
      language: ['English', 'Tamil'],
      genres: ['Sci-Fi', 'Comedy'],
      rating: 7.8,
      totalRatings: 7420,
      posterUrl: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=900&q=80',
      cast: [
        { name: 'Neil Fernandes', role: 'actor', character: 'Jay' },
        { name: 'Priya Raman', role: 'actor', character: 'Mira' },
      ],
    },
    {
      title: 'The Mango House',
      description: 'A quiet family reunion becomes a warm, funny battle over one ancestral home.',
      duration: 121,
      language: ['Tamil'],
      genres: ['Family', 'Drama'],
      rating: 7.7,
      totalRatings: 6390,
      posterUrl: 'https://images.unsplash.com/photo-1464965911861-746a04b4bca6?auto=format&fit=crop&w=900&q=80',
      cast: [
        { name: 'Sundar Rajan', role: 'actor', character: 'Raman' },
        { name: 'Janani Bose', role: 'actor', character: 'Kavya' },
      ],
    },
  ];

  const created = [];
  for (const movie of movies) {
    const { cast, ...data } = movie;
    created.push(
      await prisma.movie.create({
        data: {
          ...data,
          releaseDate: new Date('2026-05-01T00:00:00.000Z'),
          cast: { create: cast },
        },
      }),
    );
  }

  return created;
}

async function createTheaters() {
  const theaters = [
    {
      name: 'PVR Phoenix Luxe',
      address: 'Phoenix Marketcity, Velachery Main Road',
      city: 'Chennai',
      state: 'Tamil Nadu',
      pincode: '600042',
      amenities: ['Dolby Atmos', 'Recliners', 'Food Court', 'Parking'],
      latitude: 12.9916,
      longitude: 80.2178,
      screens: [
        { name: 'Audi 1', capacity: 96, screenType: 'IMAX', rows: 8, seatsPerRow: 12 },
        { name: 'Audi 2', capacity: 80, screenType: 'STANDARD', rows: 8, seatsPerRow: 10 },
      ],
    },
    {
      name: 'Sathyam Heritage',
      address: '8 Thiru Vi Ka Road, Royapettah',
      city: 'Chennai',
      state: 'Tamil Nadu',
      pincode: '600014',
      amenities: ['Dolby 7.1', 'Cafe', 'Parking'],
      latitude: 13.0557,
      longitude: 80.2570,
      screens: [
        { name: 'Main Screen', capacity: 90, screenType: 'LASER', rows: 9, seatsPerRow: 10 },
      ],
    },
    {
      name: 'INOX Marina Mall',
      address: 'OMR, Egattur',
      city: 'Chennai',
      state: 'Tamil Nadu',
      pincode: '603103',
      amenities: ['4K Projection', 'Premium Lounge', 'Parking'],
      latitude: 12.8312,
      longitude: 80.2290,
      screens: [
        { name: 'Screen 3', capacity: 84, screenType: 'STANDARD', rows: 7, seatsPerRow: 12 },
      ],
    },
    {
      name: 'AGS Cinemas T Nagar',
      address: 'North Usman Road, T Nagar',
      city: 'Chennai',
      state: 'Tamil Nadu',
      pincode: '600017',
      amenities: ['Dolby Atmos', 'Snack Bar', 'Metro Access'],
      latitude: 13.0418,
      longitude: 80.2341,
      screens: [
        { name: 'Ruby', capacity: 72, screenType: 'STANDARD', rows: 6, seatsPerRow: 12 },
        { name: 'Sapphire', capacity: 64, screenType: 'LASER', rows: 8, seatsPerRow: 8 },
      ],
    },
    {
      name: 'Escape Express Avenue',
      address: 'Express Avenue Mall, Whites Road',
      city: 'Chennai',
      state: 'Tamil Nadu',
      pincode: '600014',
      amenities: ['Luxury Seats', 'Cafe', 'Valet Parking'],
      latitude: 13.0585,
      longitude: 80.2642,
      screens: [
        { name: 'Platinum', capacity: 70, screenType: 'PREMIUM', rows: 7, seatsPerRow: 10 },
      ],
    },
    {
      name: 'PVR Orion Bengaluru',
      address: 'Orion Mall, Dr Rajkumar Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560055',
      amenities: ['IMAX', 'Dolby Atmos', 'Food Court', 'Parking'],
      latitude: 13.0108,
      longitude: 77.5547,
      screens: [
        { name: 'Audi 1', capacity: 96, screenType: 'IMAX', rows: 8, seatsPerRow: 12 },
        { name: 'Audi 4', capacity: 84, screenType: 'STANDARD', rows: 7, seatsPerRow: 12 },
      ],
    },
    {
      name: 'INOX Garuda Bengaluru',
      address: 'Garuda Mall, Magrath Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560025',
      amenities: ['4K Projection', 'Cafe', 'Parking'],
      latitude: 12.9706,
      longitude: 77.6099,
      screens: [
        { name: 'Screen 2', capacity: 80, screenType: 'LASER', rows: 8, seatsPerRow: 10 },
      ],
    },
    {
      name: 'PVR Jio World Drive Mumbai',
      address: 'Jio World Drive, Bandra Kurla Complex',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400051',
      amenities: ['Luxury Seats', 'Dolby Atmos', 'Lounge', 'Parking'],
      latitude: 19.0534,
      longitude: 72.8492,
      screens: [
        { name: 'Luxe 1', capacity: 80, screenType: 'PREMIUM', rows: 8, seatsPerRow: 10 },
        { name: 'Luxe 2', capacity: 72, screenType: 'LASER', rows: 6, seatsPerRow: 12 },
      ],
    },
    {
      name: 'Regal Colaba Mumbai',
      address: 'Shahid Bhagat Singh Road, Colaba',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400005',
      amenities: ['Heritage Hall', 'Snack Bar', 'Metro Access'],
      latitude: 18.9234,
      longitude: 72.8323,
      screens: [
        { name: 'Main Hall', capacity: 90, screenType: 'STANDARD', rows: 9, seatsPerRow: 10 },
      ],
    },
    {
      name: 'PVR Forum Hyderabad',
      address: 'Forum Sujana Mall, Kukatpally',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500072',
      amenities: ['Dolby 7.1', 'Food Court', 'Parking'],
      latitude: 17.4849,
      longitude: 78.3892,
      screens: [
        { name: 'Audi 3', capacity: 84, screenType: 'STANDARD', rows: 7, seatsPerRow: 12 },
        { name: 'Audi 5', capacity: 70, screenType: 'PREMIUM', rows: 7, seatsPerRow: 10 },
      ],
    },
    {
      name: 'AMB Gachibowli Hyderabad',
      address: 'Sarath City Capital Mall, Gachibowli',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500084',
      amenities: ['Laser Projection', 'Recliners', 'Parking'],
      latitude: 17.4576,
      longitude: 78.3686,
      screens: [
        { name: 'Screen Gold', capacity: 80, screenType: 'LASER', rows: 8, seatsPerRow: 10 },
      ],
    },
    {
      name: 'PVR Select Citywalk Delhi',
      address: 'Select Citywalk Mall, Saket',
      city: 'Delhi',
      state: 'Delhi',
      pincode: '110017',
      amenities: ['IMAX', 'Cafe', 'Parking'],
      latitude: 28.5284,
      longitude: 77.2191,
      screens: [
        { name: 'IMAX', capacity: 96, screenType: 'IMAX', rows: 8, seatsPerRow: 12 },
        { name: 'Premiere', capacity: 72, screenType: 'PREMIUM', rows: 6, seatsPerRow: 12 },
      ],
    },
    {
      name: 'Delite Cinema Delhi',
      address: 'Asaf Ali Road, Daryaganj',
      city: 'Delhi',
      state: 'Delhi',
      pincode: '110002',
      amenities: ['Heritage Hall', 'Snack Bar', 'Metro Access'],
      latitude: 28.6415,
      longitude: 77.2406,
      screens: [
        { name: 'Delite Hall', capacity: 90, screenType: 'STANDARD', rows: 9, seatsPerRow: 10 },
      ],
    },
  ];

  const createdScreens = [];

  for (const theater of theaters) {
    const { screens, ...theaterData } = theater;
    const createdTheater = await prisma.theater.create({ data: theaterData });

    for (const screen of screens) {
      const { rows, seatsPerRow, ...screenData } = screen;
      const createdScreen = await prisma.screen.create({
        data: {
          theaterId: createdTheater.id,
          ...screenData,
          seats: { create: generateSeats(rows, seatsPerRow) },
        },
        include: { seats: true, theater: true },
      });
      createdScreens.push(createdScreen);
    }
  }

  return createdScreens;
}

async function createShows(movies, screens) {
  const createdShows = [];
  const times = [
    [10, 30],
    [14, 15],
    [18, 30],
    [22, 0],
  ];

  for (let day = 0; day < 10; day += 1) {
    for (let screenIndex = 0; screenIndex < screens.length; screenIndex += 1) {
      const screen = screens[screenIndex];
      for (let timeIndex = 0; timeIndex < times.length; timeIndex += 1) {
        const time = times[timeIndex];
        const movie = movies[((day * screens.length + screenIndex) * times.length + timeIndex) % movies.length];
        const startTime = showDate(day, time[0], time[1]);
        const endTime = addMinutes(startTime, movie.duration + 25);
        const basePrice = 160 + ((screenIndex % 5) * 20) + (day % 3) * 15 + (timeIndex * 10);

        const show = await prisma.show.create({
          data: {
            movieId: movie.id,
            screenId: screen.id,
            startTime,
            endTime,
            language: movie.language[0],
            format: screen.screenType === 'IMAX' ? 'IMAX' : '2D',
            basePrice,
            showSeats: {
              create: screen.seats.map((seat) => ({
                seatId: seat.id,
                price: calculatePrice(basePrice, seat.seatType),
                status: 'AVAILABLE',
              })),
            },
          },
          include: { showSeats: { include: { seat: true } }, movie: true, screen: { include: { theater: true } } },
        });

        createdShows.push(show);
      }
    }
  }

  return createdShows;
}

async function createSampleBooking(user, show) {
  const seats = show.showSeats.slice(0, 2);
  const totalAmount = seats.reduce((sum, seat) => sum + seat.price, 0);
  const convenienceFee = Math.round(totalAmount * 0.02 * 100) / 100;
  const taxes = Math.round(totalAmount * 0.18 * 100) / 100;
  const grandTotal = totalAmount + convenienceFee + taxes;

  await prisma.showSeat.updateMany({
    where: { id: { in: seats.map((seat) => seat.id) } },
    data: { status: 'BOOKED' },
  });

  return prisma.booking.create({
    data: {
      userId: user.id,
      showId: show.id,
      status: 'CONFIRMED',
      totalAmount,
      convenienceFee,
      taxes,
      grandTotal,
      idempotencyKey: 'seed-confirmed-booking',
      confirmedAt: new Date(),
      bookingSeats: {
        create: seats.map((showSeat) => ({
          seatId: showSeat.seatId,
          price: showSeat.price,
        })),
      },
      payments: {
        create: {
          userId: user.id,
          amount: grandTotal,
          provider: 'RAZORPAY',
          status: 'COMPLETED',
          providerOrderId: 'order_seed_demo',
          providerPaymentId: 'pay_seed_demo',
          metadata: { seed: true },
        },
      },
    },
  });
}

async function createAnalytics(shows, booking) {
  await prisma.analyticsEvent.createMany({
    data: [
      {
        eventType: 'booking.confirmed',
        userId: booking.userId,
        showId: booking.showId,
        bookingId: booking.id,
        revenue: booking.grandTotal,
        seats: 2,
        metadata: { seed: true, channel: 'web' },
      },
      {
        eventType: 'show.viewed',
        showId: shows[1].id,
        seats: shows[1].showSeats.length,
        metadata: { seed: true, source: 'home' },
      },
      {
        eventType: 'seat.locked',
        showId: shows[2].id,
        seats: 3,
        metadata: { seed: true, source: 'demo' },
      },
    ],
  });
}

async function main() {
  console.log('Clearing previous demo data...');
  await clearSeededData();

  console.log('Creating demo users...');
  const { demoUser } = await createUsers();

  console.log('Creating movies, theaters, screens, seats, and shows...');
  const movies = await createMovies();
  const screens = await createTheaters();
  const shows = await createShows(movies, screens);

  console.log('Creating a sample confirmed booking...');
  const booking = await createSampleBooking(demoUser, shows[0]);
  await createAnalytics(shows, booking);

  console.log('');
  console.log('Seed complete.');
  console.log(`Demo user:  demo@movieticket.test / ${demoPassword}`);
  console.log(`Admin user: admin@movieticket.test / ${demoPassword}`);
  console.log(`Movies: ${movies.length}, screens: ${screens.length}, shows: ${shows.length}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
