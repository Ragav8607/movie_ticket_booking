const state = {
  apiBase: localStorage.getItem('mtb.apiBase') || 'http://localhost:3000/api/v1',
  token: localStorage.getItem('mtb.accessToken') || '',
  refreshToken: localStorage.getItem('mtb.refreshToken') || '',
  user: readJson(localStorage.getItem('mtb.user')),
  adminUnlocked: sessionStorage.getItem('mtb.adminUnlocked') === 'true',
  movies: [],
  theaters: [],
  shows: [],
  selectedMovie: null,
  selectedShow: null,
  showDetail: null,
  selectedSeats: new Map(),
  lockToken: '',
};

const ADMIN_PASSWORD = 'dbms-project-ticket';

const serviceChecks = [
  ['Gateway', 'http://localhost:3000/health', false],
  ['Auth', '/auth/health', false],
  ['Movies', '/movies/health', false],
  ['Theaters', '/theaters/health', false],
  ['Shows', '/shows/health', false],
  ['Inventory', '/inventory/health', false],
  ['Bookings', '/bookings/health', true],
  ['Payments', '/payments/health', true],
  ['Search', '/search/health', false],
  ['Analytics', '/analytics/health', true],
];

const $ = (selector) => document.querySelector(selector);

document.addEventListener('DOMContentLoaded', () => {
  ensureFreshSession({ silent: true });
  populateDateOptions();
  bindEvents();
  renderAccount();
  renderAdminGate();
  refreshAll();
  checkHealth();
});

function bindEvents() {
  $('#refreshButton').addEventListener('click', () => refreshAll({ preserveCurrentShow: true, notify: true }));
  $('#clearSelection').addEventListener('click', clearBookingSelection);
  $('#healthButton').addEventListener('click', checkHealth);
  $('#refreshHealth').addEventListener('click', checkHealth);
  $('#accountButton').addEventListener('click', openAccount);
  $('#closeAccount').addEventListener('click', closeAccount);
  $('#adminNavLink').addEventListener('click', () => {
    setTimeout(renderAdminGate, 0);
  });
  $('#adminPasswordForm').addEventListener('submit', unlockAdmin);
  $('#lockAdmin').addEventListener('click', lockAdminPanel);
  $('#quickSeedLogin').addEventListener('click', () => runAction(async () => {
    const result = await apiClient.request('/auth/login', {
      method: 'POST',
      auth: false,
      body: {
        email: 'demo@movieticket.test',
        password: 'SecurePass123!',
      },
    });
    saveSession(result);
  }, '#bookingOutput'));
  $('#lockButton').addEventListener('click', () => runAction(lockSelectedSeats, '#bookingOutput'));
  $('#bookButton').addEventListener('click', () => runAction(createBooking, '#bookingOutput'));
  $('#loadBookings').addEventListener('click', () => runAction(loadMyTickets, '#ticketsOutput'));
  $('#logoutButton').addEventListener('click', logout);

  $('#searchInput').addEventListener('input', debounce(renderMovies, 150));
  $('#cityInput').addEventListener('change', () => refreshShowsAndSeats({ preserveCurrentShow: false }));
  $('#dateInput').addEventListener('change', () => refreshShowsAndSeats({ preserveCurrentShow: false }));

  $('#loginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const form = new FormData(event.currentTarget);
      const result = await apiClient.request('/auth/login', {
        method: 'POST',
        auth: false,
        body: {
          email: form.get('email'),
          password: form.get('password'),
        },
      });
      saveSession(result);
    } catch (error) {
      toast(error.message);
    }
  });

  $('#signupForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const form = new FormData(event.currentTarget);
      const result = await apiClient.request('/auth/signup', {
        method: 'POST',
        auth: false,
        body: {
          firstName: form.get('firstName'),
          lastName: form.get('lastName'),
          email: form.get('email'),
          password: form.get('password'),
        },
      });
      saveSession(result);
    } catch (error) {
      toast(error.message);
    }
  });

  $('#movieForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state.adminUnlocked) {
      renderAdminGate();
      return;
    }
    if (!ensureFreshSession() || state.user?.role !== 'ADMIN') {
      openAccount();
      setActionResult('#adminOutput', {
        tone: 'bad',
        title: 'Admin sign-in required',
        message: 'Sign in with admin@movieticket.test before creating movies.',
      });
      return;
    }
    try {
      const form = new FormData(event.currentTarget);
      const payload = compact({
        title: form.get('title'),
        duration: Number(form.get('duration')),
        language: csv(form.get('language')),
        genres: csv(form.get('genres')),
        posterUrl: form.get('posterUrl'),
        description: form.get('description'),
      });
      const result = await apiClient.request('/movies', { method: 'POST', body: payload });
      renderAdminResult(result);
      toast('Movie created');
      event.currentTarget.reset();
      await refreshAll();
    } catch (error) {
      setActionResult('#adminOutput', {
        tone: 'bad',
        title: 'Movie was not created',
        message: error.message,
      });
    }
  });
}

async function refreshAll({ preserveCurrentShow = true, notify = false } = {}) {
  const selectedMovieId = state.selectedMovie?.id;
  const selectedShowId = preserveCurrentShow ? state.selectedShow?.id : null;

  await Promise.all([loadMovies(), loadTheaters()]);

  if (selectedMovieId) {
    state.selectedMovie = state.movies.find((movie) => movie.id === selectedMovieId) || state.selectedMovie;
    renderMovieDetail(state.selectedMovie);
    updateHero(state.selectedMovie);
  }

  if (!state.selectedMovie && state.movies.length) {
    await selectMovie(state.movies[0].id);
  } else if (state.selectedMovie) {
    await refreshShowsAndSeats({ selectedShowId });
  } else {
    renderMovies();
    renderShowtimes();
  }

  if (notify) {
    toast('Shows and seats refreshed');
  }
}

async function loadMovies() {
  const query = new URLSearchParams({ limit: '24', sortBy: 'rating', sortOrder: 'desc' });
  const result = await safeApi(`/movies?${query}`, { auth: false });
  state.movies = normalizeList(result);
  $('#movieMeta').textContent = `${state.movies.length} movies available`;
  renderMovies();
  updateHero(state.selectedMovie || state.movies[0]);
}

async function loadTheaters() {
  const city = $('#cityInput').value.trim();
  const query = new URLSearchParams({ limit: '20' });
  if (city) query.set('city', city);
  const result = await safeApi(`/theaters?${query}`, { auth: false });
  state.theaters = normalizeList(result);
}

async function refreshShows() {
  const query = new URLSearchParams({ limit: '60' });
  const city = $('#cityInput').value.trim();
  const date = $('#dateInput').value;
  if (city) query.set('city', city);
  if (date) query.set('date', date);

  const result = await safeApi(`/shows?${query}`, { auth: false });
  state.shows = normalizeList(result);
  renderShowtimes();
}

async function refreshShowsAndSeats({ selectedShowId = state.selectedShow?.id, preserveCurrentShow = true } = {}) {
  await refreshShows();

  if (!state.shows.length) {
    state.selectedShow = null;
    state.showDetail = null;
    state.selectedSeats.clear();
    state.lockToken = '';
    $('#seatMap').innerHTML = '';
    updateSummary();
    return;
  }

  const refreshedShow = selectedShowId
    ? state.shows.find((show) => show.id === selectedShowId)
    : null;

  if (refreshedShow && preserveCurrentShow !== false) {
    state.selectedShow = refreshedShow;
    await loadShowSeats(refreshedShow.id, { keepSelection: true });
    renderShowtimes();
    return;
  }

  if (!preserveCurrentShow) {
    state.selectedShow = null;
    state.showDetail = null;
    state.selectedSeats.clear();
    state.lockToken = '';
    $('#seatMap').innerHTML = '';
    updateSummary();
  }
}

function renderMovies() {
  const search = $('#searchInput').value.trim().toLowerCase();
  const movies = state.movies.filter((movie) => {
    const haystack = [movie.title, movie.description, ...(movie.genres || []), ...(movie.language || [])]
      .join(' ')
      .toLowerCase();
    return !search || haystack.includes(search);
  });

  $('#movieGrid').innerHTML = movies.length
    ? movies.map(renderMovieCard).join('')
    : `<div class="empty-state"><strong>No movies found</strong><span>Run npm run db:seed, then refresh the app.</span></div>`;

  document.querySelectorAll('[data-movie-id]').forEach((card) => {
    card.addEventListener('click', () => selectMovie(card.dataset.movieId));
  });
}

function renderMovieCard(movie) {
  const active = state.selectedMovie?.id === movie.id ? 'active' : '';
  const genres = (movie.genres || []).slice(0, 2).join(' / ') || 'Movie';
  return `
    <button class="movie-card ${active}" data-movie-id="${escapeHtml(movie.id)}">
      <div class="poster" style="${posterStyle(movie.posterUrl)}">
        <span class="rating">★ ${movie.rating || 'New'}</span>
      </div>
      <h3>${escapeHtml(movie.title)}</h3>
      <p>${escapeHtml(genres)} · ${movie.duration || '-'} min</p>
    </button>
  `;
}

async function selectMovie(movieId) {
  const movie = state.movies.find((item) => item.id === movieId);
  if (!movie) return;

  state.selectedMovie = movie;
  state.selectedShow = null;
  state.showDetail = null;
  state.selectedSeats.clear();
  state.lockToken = '';
  renderMovies();
  updateHero(movie);
  renderMovieDetail(movie);
  await refreshShows();
  updateSummary();
  location.hash = 'showtimes';
}

function updateHero(movie) {
  if (!movie) return;
  $('#heroMedia').style = posterStyle(movie.posterUrl);
  $('#heroTitle').textContent = movie.title;
  $('#heroCopy').textContent = movie.description || 'Book your seats for the latest showtimes.';
}

function renderMovieDetail(movie) {
  $('#movieDetail').innerHTML = `
    <div class="detail-poster" style="${posterStyle(movie.posterUrl)}"></div>
    <span class="eyebrow">${escapeHtml((movie.language || []).join(', ') || 'Now showing')}</span>
    <h2>${escapeHtml(movie.title)}</h2>
    <div class="pill-row">
      ${(movie.genres || []).map((genre) => `<span class="pill">${escapeHtml(genre)}</span>`).join('')}
      <span class="pill">${movie.duration || '-'} min</span>
      <span class="pill">★ ${movie.rating || 'New'}</span>
    </div>
    <p class="detail-copy">${escapeHtml(movie.description || 'No description available.')}</p>
  `;
}

function renderShowtimes() {
  const container = $('#showtimeList');
  if (!state.selectedMovie) {
    container.innerHTML = `<div class="empty-state"><strong>Select a movie</strong><span>Then choose a showtime.</span></div>`;
    return;
  }

  let shows = state.shows.filter((show) => show.movieId === state.selectedMovie.id || show.movie?.id === state.selectedMovie.id);
  if (!shows.length) {
    shows = state.shows;
  }
  if (!shows.length) {
    container.innerHTML = `<div class="empty-state"><strong>No showtimes</strong><span>Try another date or city.</span></div>`;
    return;
  }

  const grouped = groupBy(shows, (show) => show.screen?.theater?.name || 'Theater');
  container.innerHTML = Object.entries(grouped).map(([theater, theaterShows]) => {
    const address = theaterShows[0]?.screen?.theater?.address || theaterShows[0]?.screen?.theater?.city || '';
    return `
      <article class="theater-row">
        <h3>${escapeHtml(theater)}</h3>
        <p>${escapeHtml(address)}</p>
        <div class="time-grid">
          ${theaterShows.map(renderTimeChip).join('')}
        </div>
      </article>
    `;
  }).join('');

  document.querySelectorAll('[data-show-id]').forEach((button) => {
    button.addEventListener('click', () => selectShow(button.dataset.showId));
  });
}

function renderTimeChip(show) {
  const active = state.selectedShow?.id === show.id ? 'active' : '';
  const time = new Date(show.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const seats = `${show.availableSeats || 0}/${show.totalSeats || 0}`;
  return `
    <button class="time-chip ${active}" data-show-id="${escapeHtml(show.id)}">
      ${time} · ₹${show.basePrice} · ${seats}
    </button>
  `;
}

async function selectShow(showId) {
  const show = state.shows.find((item) => item.id === showId);
  if (!show) return;
  state.selectedShow = show;
  if (show.movie && show.movie.id !== state.selectedMovie?.id) {
    state.selectedMovie = {
      ...show.movie,
      description: state.movies.find((movie) => movie.id === show.movie.id)?.description,
    };
    renderMovieDetail(state.selectedMovie);
    updateHero(state.selectedMovie);
    renderMovies();
  }
  state.selectedSeats.clear();
  state.lockToken = '';
  renderShowtimes();
  await loadShowSeats(showId);
  location.hash = 'tickets';
}

async function loadShowSeats(showId, { keepSelection = false } = {}) {
  const result = await api(`/shows/${showId}`, { auth: false });
  const availability = await safeApi(`/inventory/availability/${showId}`, { auth: false });
  const showSeats = mergeLiveSeatAvailability(result.showSeats || [], availability?.seats || []);
  state.showDetail = { ...result, showSeats };
  if (keepSelection) {
    keepOnlyAvailableSelectedSeats(showSeats);
  }
  renderSeatMap(showSeats);
  updateSummary();
}

function mergeLiveSeatAvailability(showSeats, availabilitySeats) {
  if (!availabilitySeats.length) return showSeats;

  const availabilityBySeatId = new Map(availabilitySeats.map((seat) => [seat.seatId, seat]));
  return showSeats.map((showSeat) => {
    const liveSeat = availabilityBySeatId.get(showSeat.seatId);
    if (!liveSeat) return showSeat;

    return {
      ...showSeat,
      price: liveSeat.price ?? showSeat.price,
      status: liveSeat.status || showSeat.status,
      lockExpiresAt: liveSeat.lockExpiresAt,
      seat: {
        ...(showSeat.seat || {}),
        row: liveSeat.row ?? showSeat.seat?.row,
        column: liveSeat.column ?? showSeat.seat?.column,
        seatType: liveSeat.seatType ?? showSeat.seat?.seatType,
        seatNumber: showSeat.seat?.seatNumber || `${liveSeat.row || ''}${liveSeat.column || ''}`,
      },
    };
  });
}

function renderSeatMap(showSeats) {
  $('#seatTitle').textContent = `${state.selectedMovie?.title || 'Seat'} tickets`;

  if (!showSeats.length) {
    $('#seatMap').innerHTML = `<div class="empty-state"><strong>No seats found</strong><span>This show has no seat inventory.</span></div>`;
    return;
  }

  const rows = groupBy(showSeats, (showSeat) => showSeat.seat?.row || 'A');
  $('#seatMap').innerHTML = Object.entries(rows).map(([row, seats]) => `
    <div class="seat-row">
      <span class="row-label">${escapeHtml(row)}</span>
      ${seats
        .sort((a, b) => (a.seat?.column || 0) - (b.seat?.column || 0))
        .map(renderSeat)
        .join('')}
    </div>
  `).join('');

  document.querySelectorAll('[data-seat-id]').forEach((button) => {
    button.addEventListener('click', () => toggleSeat(button));
  });
}

function renderSeat(showSeat) {
  const status = String(showSeat.status || 'AVAILABLE').toLowerCase();
  const selected = state.selectedSeats.has(showSeat.seatId) ? 'selected' : '';
  const disabled = status !== 'available' ? 'disabled' : '';
  return `
    <button
      class="seat ${status} ${selected}"
      data-seat-id="${escapeHtml(showSeat.seatId)}"
      data-price="${showSeat.price}"
      title="${escapeHtml(showSeat.seat?.seatNumber || showSeat.seatId)} · ₹${showSeat.price}"
      ${disabled}
    >${escapeHtml(showSeat.seat?.seatNumber || '')}</button>
  `;
}

function toggleSeat(button) {
  const seatId = button.dataset.seatId;
  const price = Number(button.dataset.price || 0);
  const label = button.textContent.trim();

  if (state.selectedSeats.has(seatId)) {
    state.selectedSeats.delete(seatId);
    button.classList.remove('selected');
  } else {
    state.selectedSeats.set(seatId, { price, label });
    button.classList.add('selected');
  }

  state.lockToken = '';
  updateSummary();
}

function updateSummary() {
  const show = state.showDetail || state.selectedShow;
  const selectedSeats = Array.from(state.selectedSeats.values());
  const amount = selectedSeats.reduce((sum, seat) => sum + seat.price, 0);
  const fee = amount ? Math.round(amount * 0.02 * 100) / 100 : 0;
  const taxes = amount ? Math.round(amount * 0.18 * 100) / 100 : 0;
  const total = amount + fee + taxes;

  $('#summaryMovie').textContent = state.selectedMovie?.title || '-';
  $('#summaryTheater').textContent = show?.screen?.theater?.name || state.selectedShow?.screen?.theater?.name || '-';
  $('#summaryTime').textContent = show?.startTime ? new Date(show.startTime).toLocaleString() : '-';
  $('#summarySeats').textContent = selectedSeats.length ? selectedSeats.map((seat) => seat.label).join(', ') : '-';
  $('#summaryTotal').textContent = `₹${total.toFixed(2)}`;
}

async function lockSelectedSeats() {
  if (!state.selectedShow) {
    toast('Choose a showtime first');
    return;
  }
  if (!state.selectedSeats.size) {
    toast('Select seats first');
    return;
  }
  if (!ensureFreshSession()) {
    openAccount();
    toast('Sign in before locking seats');
    return;
  }
  if (state.lockToken) {
    toast('Selected seats are already locked');
    renderLockResult({
      lockToken: state.lockToken,
      lockedSeats: Array.from(state.selectedSeats.keys()),
    });
    return;
  }

  const seatIds = Array.from(state.selectedSeats.keys());
  setActionResult('#bookingOutput', {
    tone: 'info',
    title: 'Locking selected seats',
    message: 'Checking live availability and reserving your seats for payment.',
  });

  const result = await apiClient.request('/inventory/lock', {
    method: 'POST',
    body: {
      showId: state.selectedShow.id,
      seatIds,
      ttlSeconds: 600,
    },
  });

  state.lockToken = result.lockToken;
  renderLockResult(result);
  toast('Seats locked for 10 minutes');
}

async function createBooking() {
  if (!state.lockToken) {
    toast('Lock seats before booking');
    return;
  }
  if (!ensureFreshSession()) {
    openAccount();
    toast('Sign in again before booking');
    return;
  }

  const idempotencyKey = crypto.randomUUID ? crypto.randomUUID() : `web-${Date.now()}`;
  setActionResult('#bookingOutput', {
    tone: 'info',
    title: 'Creating booking',
    message: 'Turning your seat lock into a booking record.',
  });

  const result = await apiClient.request('/bookings', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': idempotencyKey },
    body: {
      showId: state.selectedShow.id,
      seatIds: Array.from(state.selectedSeats.keys()),
      lockToken: state.lockToken,
      idempotencyKey,
    },
  });

  renderBookingResult(result);
  toast('Booking created');
  state.selectedSeats.clear();
  state.lockToken = '';
  await refreshShows();
  await loadShowSeats(state.selectedShow.id);
}

async function checkHealth() {
  const container = $('#healthGrid');
  container.innerHTML = serviceChecks.map(([name]) => `
    <div class="health-card"><strong>${name}</strong><span>Checking</span></div>
  `).join('');

  const cards = Array.from(container.children);
  await Promise.all(serviceChecks.map(async ([name, path, auth], index) => {
    try {
      const url = path.startsWith('http') ? path : state.apiBase + path;
      const response = await fetch(url, {
        headers: auth && state.token ? { Authorization: `Bearer ${state.token}` } : {},
      });
      cards[index].innerHTML = `<strong>${name}</strong><span class="${response.ok ? 'ok' : 'bad'}">${response.ok ? 'Online' : response.status}</span>`;
    } catch (error) {
      cards[index].innerHTML = `<strong>${name}</strong><span class="bad">${escapeHtml(error.message)}</span>`;
    }
  }));
}

async function loadMyTickets() {
  if (!ensureFreshSession()) {
    openAccount();
    toast('Sign in again to view tickets');
    return;
  }
  const result = await apiClient.request('/bookings');
  renderTickets(result);
}

function saveSession(result) {
  state.token = result.accessToken || '';
  state.refreshToken = result.refreshToken || '';
  state.user = decodeJwt(state.token);
  localStorage.setItem('mtb.accessToken', state.token);
  localStorage.setItem('mtb.refreshToken', state.refreshToken);
  localStorage.setItem('mtb.user', JSON.stringify(state.user || {}));
  renderAccount();
  closeAccount();
  toast('Signed in');
}

function logout() {
  state.token = '';
  state.refreshToken = '';
  state.user = null;
  localStorage.removeItem('mtb.accessToken');
  localStorage.removeItem('mtb.refreshToken');
  localStorage.removeItem('mtb.user');
  renderAccount();
  toast('Signed out');
}

function ensureFreshSession({ silent = false } = {}) {
  if (!state.token) return false;

  const payload = decodeJwt(state.token);
  if (!payload?.exp) {
    clearSession();
    if (!silent) toast('Session expired. Sign in again.');
    return false;
  }

  if (payload.exp * 1000 <= Date.now() + 5000) {
    clearSession();
    if (!silent) toast('Session expired. Sign in again.');
    return false;
  }

  state.user = payload;
  localStorage.setItem('mtb.user', JSON.stringify(payload));
  return true;
}

function clearSession() {
  state.token = '';
  state.refreshToken = '';
  state.user = null;
  localStorage.removeItem('mtb.accessToken');
  localStorage.removeItem('mtb.refreshToken');
  localStorage.removeItem('mtb.user');
  renderAccount();
}

function renderAccount() {
  const signedIn = Boolean(state.token);
  $('#accountButton').textContent = signedIn ? state.user?.email || 'Account' : 'Sign in';
  $('#signedOut').classList.toggle('hidden', signedIn);
  $('#signedIn').classList.toggle('hidden', !signedIn);
  $('#accountTitle').textContent = signedIn ? 'Your account' : 'Sign in';
  $('#userBadge').innerHTML = signedIn
    ? `<strong>${escapeHtml(state.user?.email || 'Signed in')}</strong><span>${escapeHtml(state.user?.role || 'USER')}</span>`
    : '';
}

function renderAdminGate() {
  $('#adminGate').classList.toggle('hidden', state.adminUnlocked);
  $('#adminContent').classList.toggle('hidden', !state.adminUnlocked);
  if (state.adminUnlocked) {
    $('#adminGateMessage').textContent = '';
  }
}

function unlockAdmin(event) {
  event.preventDefault();
  const password = new FormData(event.currentTarget).get('password');

  if (password !== ADMIN_PASSWORD) {
    state.adminUnlocked = false;
    sessionStorage.removeItem('mtb.adminUnlocked');
    $('#adminGateMessage').textContent = 'Incorrect admin password.';
    $('#adminPasswordInput').select();
    return;
  }

  state.adminUnlocked = true;
  sessionStorage.setItem('mtb.adminUnlocked', 'true');
  event.currentTarget.reset();
  renderAdminGate();
  checkHealth();
  toast('Admin dashboard unlocked');
}

function lockAdminPanel() {
  state.adminUnlocked = false;
  sessionStorage.removeItem('mtb.adminUnlocked');
  renderAdminGate();
  toast('Admin dashboard locked');
}

function openAccount() {
  $('#accountPanel').classList.add('open');
  $('#accountPanel').setAttribute('aria-hidden', 'false');
}

function closeAccount() {
  $('#accountPanel').classList.remove('open');
  $('#accountPanel').setAttribute('aria-hidden', 'true');
}

function clearBookingSelection() {
  state.selectedMovie = null;
  state.selectedShow = null;
  state.showDetail = null;
  state.selectedSeats.clear();
  state.lockToken = '';
  $('#movieDetail').innerHTML = `<div class="empty-state"><strong>Select a movie</strong><span>Movie details and matching showtimes will appear here.</span></div>`;
  $('#showtimeList').innerHTML = '';
  $('#seatMap').innerHTML = '';
  $('#bookingOutput').innerHTML = '';
  renderMovies();
  updateSummary();
}

async function runAction(action, resultSelector) {
  try {
    await action();
  } catch (error) {
    setActionResult(resultSelector, {
      tone: 'bad',
      title: 'Something went wrong',
      message: error.message,
    });
  }
}

function setActionResult(selector, { tone = 'ok', title, message, items = [] }) {
  const itemMarkup = items.length
    ? `<div class="result-facts">${items.map(([label, value]) => `
        <div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>
      `).join('')}</div>`
    : '';

  $(selector).innerHTML = `
    <article class="result-card ${tone}">
      <strong>${escapeHtml(title)}</strong>
      ${message ? `<p>${escapeHtml(message)}</p>` : ''}
      ${itemMarkup}
    </article>
  `;
}

function renderLockResult(result) {
  const expires = result.expiresAt ? new Date(result.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '10 minutes';
  const labels = Array.from(state.selectedSeats.values()).map((seat) => seat.label).join(', ');
  setActionResult('#bookingOutput', {
    tone: 'ok',
    title: 'Seats locked',
    message: 'Your selected seats are reserved while you complete the booking.',
    items: [
      ['Seats', labels || `${result.lockedSeats?.length || 0} selected`],
      ['Expires', expires],
      ['Token', shortToken(result.lockToken)],
    ],
  });
}

function renderBookingResult(result) {
  const seats = result.seats?.map((seat) => `${seat.row}${seat.column}`).join(', ') || $('#summarySeats').textContent;
  setActionResult('#bookingOutput', {
    tone: 'ok',
    title: 'Booking created',
    message: 'Your ticket is ready in the account panel. Complete payment from the backend flow when needed.',
    items: [
      ['Reference', result.bookingRef || result.bookingId || '-'],
      ['Status', result.status || 'LOCKED'],
      ['Seats', seats],
      ['Total', formatCurrency(result.grandTotal || 0)],
    ],
  });
}

function renderAdminResult(movie) {
  setActionResult('#adminOutput', {
    tone: 'ok',
    title: 'Movie added',
    message: `${movie.title || 'The movie'} is now available in the catalog.`,
    items: [
      ['Duration', `${movie.duration || '-'} min`],
      ['Languages', (movie.language || []).join(', ') || '-'],
      ['Genres', (movie.genres || []).join(', ') || '-'],
    ],
  });
}

function renderTickets(result) {
  const tickets = normalizeList(result);
  if (!tickets.length) {
    $('#ticketsOutput').innerHTML = `<div class="empty-state slim"><strong>No tickets yet</strong><span>Your bookings will appear here after you create one.</span></div>`;
    return;
  }

  $('#ticketsOutput').innerHTML = tickets.map((ticket) => {
    const show = ticket.show || {};
    const movie = show.movie || {};
    const screen = show.screen || {};
    const theater = screen.theater || {};
    const seats = (ticket.bookingSeats || [])
      .map((bookingSeat) => bookingSeat.seat?.seatNumber || `${bookingSeat.seat?.row || ''}${bookingSeat.seat?.column || ''}` || bookingSeat.seatId)
      .filter(Boolean)
      .join(', ');
    const date = show.startTime ? new Date(show.startTime).toLocaleString() : 'Showtime pending';
    return `
      <article class="ticket-card">
        <div class="ticket-poster" style="${posterStyle(movie.posterUrl)}"></div>
        <div>
          <strong>${escapeHtml(movie.title || 'Movie ticket')}</strong>
          <span>${escapeHtml(theater.name || 'Theater')} ${screen.name ? `- ${escapeHtml(screen.name)}` : ''}</span>
          <span>${escapeHtml(date)}</span>
          <span>Seats: ${escapeHtml(seats || '-')}</span>
          <span>Ref: ${escapeHtml(ticket.bookingRef || ticket.id)}</span>
        </div>
        <div class="ticket-price">
          <strong>${formatCurrency(ticket.grandTotal || 0)}</strong>
          <span>${escapeHtml(ticket.status || 'BOOKED')}</span>
        </div>
      </article>
    `;
  }).join('');
}

async function api(path, options = {}) {
  return apiClient.request(path, options);
}

function populateDateOptions() {
  const select = $('#dateInput');
  const formatter = new Intl.DateTimeFormat([], { weekday: 'short', month: 'short', day: 'numeric' });
  const options = [];

  for (let day = 0; day < 14; day += 1) {
    const date = new Date();
    date.setDate(date.getDate() + day);
    const value = toDateInputValue(date);
    const label = day === 0 ? `Today - ${formatter.format(date)}` : formatter.format(date);
    options.push(`<option value="${value}">${escapeHtml(label)}</option>`);
  }

  select.innerHTML = options.join('');
}

async function safeApi(path, options = {}) {
  return apiClient.safe(path, options);
}

const apiClient = {
  async request(path, options = {}) {
    const result = await this.safe(path, options);
    if (result?.__error) throw new Error(result.error);
    return result;
  },

  async safe(path, options = {}) {
    const headers = {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    };

    if (options.auth !== false && state.token) {
      headers.Authorization = `Bearer ${state.token}`;
    }

    try {
      const response = await fetch(state.apiBase + path, {
        method: options.method || 'GET',
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      const text = await response.text();
      const data = parseResponseBody(text);

      if (!response.ok) {
        const message = toErrorMessage(data, response.statusText);
        if (response.status === 401) {
          clearSession();
          openAccount();
        }
        toast(message);
        return { __error: true, status: response.status, error: message, data };
      }

      return data;
    } catch (error) {
      toast(error.message);
      return { __error: true, error: error.message };
    }
  },
};

function parseResponseBody(text) {
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function toErrorMessage(data, fallback) {
  if (Array.isArray(data?.message)) return data.message.join(', ');
  return data?.error || data?.message || fallback || 'Request failed';
}

function normalizeList(result) {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.data)) return result.data;
  if (Array.isArray(result?.items)) return result.items;
  if (Array.isArray(result?.results)) return result.results;
  return [];
}

function posterStyle(url) {
  return url ? `background-image: linear-gradient(90deg, rgba(17,24,39,.05), rgba(17,24,39,.72)), url('${escapeAttr(url)}')` : '';
}

function groupBy(items, getKey) {
  return items.reduce((groups, item) => {
    const key = getKey(item);
    groups[key] ||= [];
    groups[key].push(item);
    return groups;
  }, {});
}

function keepOnlyAvailableSelectedSeats(showSeats) {
  const availableSeatIds = new Set(
    showSeats
      .filter((showSeat) => String(showSeat.status || '').toUpperCase() === 'AVAILABLE')
      .map((showSeat) => showSeat.seatId),
  );

  for (const seatId of state.selectedSeats.keys()) {
    if (!availableSeatIds.has(seatId)) {
      state.selectedSeats.delete(seatId);
    }
  }
}

function getUserId() {
  return state.user?.sub || state.user?.id || '';
}

function formatCurrency(value) {
  return `₹${Number(value || 0).toFixed(2)}`;
}

function toDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shortToken(value) {
  if (!value) return '-';
  const token = String(value).split(':').pop();
  return token.length > 8 ? `${token.slice(0, 8)}...` : token;
}

function decodeJwt(token) {
  try {
    if (!token) return null;
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return null;
  }
}

function csv(value) {
  return String(value || '').split(',').map((item) => item.trim()).filter(Boolean);
}

function compact(value) {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => {
    if (Array.isArray(entry)) return entry.length > 0;
    return entry !== undefined && entry !== null && entry !== '';
  }));
}

function readJson(value) {
  try {
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

function toast(message) {
  const toastEl = $('#toast');
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => toastEl.classList.add('hidden'), 3200);
}

function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeAttr(value) {
  return String(value ?? '').replace(/'/g, '%27').replace(/\)/g, '%29');
}
