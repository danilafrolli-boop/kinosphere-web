document.addEventListener('DOMContentLoaded', () => {
    initFeedbackForm();
    initHomeFromServer();
    initCatalogFromServer();
    initMovieDetailFromServer();
    initAuthAndWatchlist();
    loadWeatherApi();
});

function getAuthToken() {
    return localStorage.getItem('kinosphere_token');
}

/* Рисование обложек на Canvas для карточек из БД */
function drawPosterOnCanvas(img, title, subtitle, index) {
    const palettes = [
        ['#1e3a8a', '#0f172a', '#38bdf8'],
        ['#7c2d12', '#1c1917', '#fb923c'],
        ['#064e3b', '#022c22', '#34d399'],
        ['#4c1d95', '#1e1b4b', '#c084fc'],
        ['#831843', '#1f1218', '#f472b6'],
        ['#713f12', '#1c1917', '#facc15']
    ];
    const [c1, c2, accent] = palettes[index % palettes.length];
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 400, 600);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 400, 600);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, 352, 552);

    ctx.beginPath();
    ctx.arc(200, 210, 60, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(186, 185);
    ctx.lineTo(186, 235);
    ctx.lineTo(226, 210);
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title.slice(0, 22), 200, 340);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '16px sans-serif';
    ctx.fillText(subtitle.slice(0, 32), 200, 380);

    ctx.fillStyle = accent;
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('КИНОСФЕРА', 200, 540);

    img.src = canvas.toDataURL('image/png');
}

function createMediaCard(item, index) {
    const article = document.createElement('article');
    article.className = 'movie-card';
    article.dataset.type = item.type;
    article.dataset.genre = item.genre;
    article.dataset.year = item.year;
    article.dataset.rating = item.rating;

    article.innerHTML = `
        <img alt="Постер ${item.title}" class="movie-card-img">
        <div class="movie-card-content">
            <h3><a href="movie.html?id=${item.id}">${item.title}</a></h3>
            <p class="movie-meta">${item.year} • ${item.genre_label}</p>
            <span class="rating-badge">★ ${item.rating}</span>
        </div>
    `;
    const img = article.querySelector('img');
    drawPosterOnCanvas(img, item.title, `${item.year} • ${item.genre_label}`, index);
    return article;
}

/* 1. Загрузка популярной подборки на Главной из БД */
async function initHomeFromServer() {
    const homeGrid = document.querySelector('.home-page .catalog-grid');
    if (!homeGrid) return;

    try {
        const res = await fetch('/api/media');
        const items = await res.json();
        homeGrid.innerHTML = '';
        items.slice(0, 6).forEach((item, idx) => homeGrid.appendChild(createMediaCard(item, idx)));
    } catch (e) {
        homeGrid.innerHTML = '<p class="error-msg">Не удалось загрузить подборку с сервера.</p>';
    }
}

/* 2. Загрузка всех 15 элементов из БД в Каталог + фильтрация */
async function initCatalogFromServer() {
    const catalogGrid = document.querySelector('.catalog-page .catalog-grid');
    const filterForm = document.getElementById('filter-form');
    if (!catalogGrid) return;

    let allItems = [];
    try {
        const res = await fetch('/api/media');
        allItems = await res.json();
        catalogGrid.innerHTML = '';
        allItems.forEach((item, idx) => catalogGrid.appendChild(createMediaCard(item, idx)));
    } catch (e) {
        catalogGrid.innerHTML = '<p class="error-msg">Ошибка соединения с сервером FastAPI.</p>';
        return;
    }

    if (!filterForm) return;
    const applyBtn = filterForm.querySelector('button');
    const errorMsg = document.getElementById('filter-error');

    applyBtn.addEventListener('click', () => {
        const selectedTypes = Array.from(filterForm.querySelectorAll('input[name="type"]:checked')).map(cb => cb.value);
        const selectedGenres = Array.from(filterForm.querySelectorAll('input[name="genre"]:checked')).map(cb => cb.value);
        const selectedEra = filterForm.querySelector('input[name="era"]:checked')?.value || 'all';
        const sortBy = filterForm.querySelector('input[name="sort"]:checked')?.value || 'rating';

        if (selectedTypes.length === 0) {
            if (errorMsg) errorMsg.textContent = 'Выберите хотя бы один тип релиза (Фильмы или Сериалы).';
            return;
        }
        if (errorMsg) errorMsg.textContent = '';

        const filtered = allItems.filter(item => {
            const matchType = selectedTypes.includes(item.type);
            const matchGenre = selectedGenres.length === 0 || selectedGenres.includes(item.genre);
            let matchEra = true;
            if (selectedEra === '2020s') matchEra = item.year >= 2020;
            if (selectedEra === '2010s') matchEra = item.year >= 2010 && item.year <= 2019;
            return matchType && matchGenre && matchEra;
        });

        filtered.sort((a, b) => sortBy === 'rating' ? b.rating - a.rating : b.year - a.year);
        catalogGrid.innerHTML = '';
        filtered.forEach((item, idx) => catalogGrid.appendChild(createMediaCard(item, idx)));
    });
}

/* 3. Загрузка одного элемента по ID из БД на странице movie.html */
async function initMovieDetailFromServer() {
    const detailCard = document.querySelector('.movie-detail-card');
    if (!detailCard) return;

    const params = new URLSearchParams(window.location.search);
    const mediaId = params.get('id') || 12;

    try {
        const res = await fetch(`/api/media/${mediaId}`);
        if (!res.ok) throw new Error('Элемент не найден');
        const item = await res.json();

        const titleEl = detailCard.querySelector('h1');
        if (titleEl) titleEl.textContent = item.title;

        const taglineEl = detailCard.querySelector('.movie-tagline');
        if (taglineEl) taglineEl.textContent = `«${item.tagline}»`;

        const descEl = detailCard.querySelector('.movie-description p');
        if (descEl) descEl.textContent = item.description;

        const img = detailCard.querySelector('.movie-main-img');
        if (img) drawPosterOnCanvas(img, item.title, `${item.year} • ${item.genre_label}`, item.id);

        const tbody = detailCard.querySelector('.specs-table tbody');
        if (tbody) {
            tbody.innerHTML = `
                <tr><th>Тип релиза</th><td>${item.type === 'movie' ? 'Фильм' : 'Сериал'}</td></tr>
                <tr><th>Год выпуска</th><td>${item.year}</td></tr>
                <tr><th>Страна</th><td>${item.country}</td></tr>
                <tr><th>Жанр</th><td>${item.genre_label}</td></tr>
                <tr><th>Режиссер</th><td>${item.director}</td></tr>
                <tr><th>Длительность</th><td>${item.duration}</td></tr>
                <tr><th>Рейтинг проекта</th><td class="rating-text">★ ${item.rating} (КиноПоиск)</td></tr>
            `;
        }

        const addBtn = detailCard.querySelector('.btn-primary');
        if (addBtn) {
            addBtn.addEventListener('click', async () => {
                const token = getAuthToken();
                if (!token) {
                    alert('Сначала войдите в аккаунт на вкладке «Избранное»!');
                    window.location.href = 'watchlist.html';
                    return;
                }
                const addRes = await fetch('/api/watchlist', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({ media_id: item.id })
                });
                const data = await addRes.json();
                if (addRes.ok) {
                    addBtn.textContent = '✓ Сохранено в базе (Избранное)';
                    addBtn.classList.add('btn-added');
                } else {
                    alert(data.detail || 'Уже в списке');
                }
            });
        }
    } catch (e) {
        detailCard.innerHTML = '<p class="error-msg">Элемент с таким идентификатором не найден в базе данных.</p>';
    }

    const toggleFactsBtn = document.getElementById('toggle-facts-btn');
    const extraFactsBox = document.getElementById('extra-facts');
    if (toggleFactsBtn && extraFactsBox) {
        toggleFactsBtn.addEventListener('click', () => {
            const isHidden = extraFactsBox.classList.toggle('hidden');
            toggleFactsBtn.textContent = isHidden ? 'Показать интересные факты о сериале' : 'Скрыть интересные факты';
        });
    }
}

/* 4. Регистрация, вход и личный список «Избранное» из БД (watchlist.html) */
function initAuthAndWatchlist() {
    const authSection = document.getElementById('auth-section');
    const profileSection = document.getElementById('profile-section');
    if (!authSection || !profileSection) return;

    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const logoutBtn = document.getElementById('logout-btn');

    async function loadUserWatchlist() {
        const token = getAuthToken();
        if (!token) {
            authSection.classList.remove('hidden');
            profileSection.classList.add('hidden');
            return;
        }

        const res = await fetch('/api/watchlist', {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!res.ok) {
            localStorage.removeItem('kinosphere_token');
            authSection.classList.remove('hidden');
            profileSection.classList.add('hidden');
            return;
        }

        const data = await res.json();
        authSection.classList.add('hidden');
        profileSection.classList.remove('hidden');

        document.getElementById('profile-greeting').textContent = `Добро пожаловать, ${data.user.username}!`;
        document.getElementById('profile-email').textContent = `Email аккаунта: ${data.user.email}`;
        document.getElementById('watchlist-counter').textContent = `Отложенные материалы (${data.items.length})`;

        const grid = document.getElementById('watchlist-grid');
        grid.innerHTML = '';

        if (data.items.length === 0) {
            grid.innerHTML = '<p>Ваш список «Избранное» пока пуст. Добавьте фильмы из каталога!</p>';
            return;
        }

        data.items.forEach((item, idx) => {
            const card = document.createElement('article');
            card.className = item.is_watched ? 'movie-card watched' : 'movie-card';
            card.innerHTML = `
                <img alt="Постер ${item.title}" class="movie-card-img">
                <div class="movie-card-content">
                    <h3><a href="movie.html?id=${item.id}">${item.title}</a></h3>
                    <p class="movie-meta">${item.year} • ${item.genre_label}</p>
                    <div class="watchlist-controls">
                        <label class="checkbox-label">
                            <input type="checkbox" ${item.is_watched ? 'checked' : ''}> Просмотрено
                        </label>
                        <button type="button" class="btn-danger btn-small">Убрать из списка</button>
                    </div>
                </div>
            `;
            drawPosterOnCanvas(card.querySelector('img'), item.title, `${item.year} • ${item.genre_label}`, idx);

            card.querySelector('input[type="checkbox"]').addEventListener('change', async (e) => {
                await fetch(`/api/watchlist/${item.watchlist_id}`, {
                    method: 'PATCH',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({ is_watched: e.target.checked })
                });
                card.classList.toggle('watched', e.target.checked);
            });

            card.querySelector('.btn-danger').addEventListener('click', async () => {
                await fetch(`/api/watchlist/${item.watchlist_id}`, {
                    method: 'DELETE',
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                loadUserWatchlist();
            });

            grid.appendChild(card);
        });
    }

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = document.getElementById('login-error');
        errEl.textContent = '';
        const email = document.getElementById('login-email').value;
        const password = document.getElementById('login-password').value;

        const res = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const data = await res.json();
        if (res.ok) {
            localStorage.setItem('kinosphere_token', data.token);
            loadUserWatchlist();
        } else {
            errEl.textContent = data.detail || 'Ошибка входа';
        }
    });

    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = document.getElementById('reg-error');
        errEl.textContent = '';
        const username = document.getElementById('reg-username').value;
        const email = document.getElementById('reg-email').value;
        const password = document.getElementById('reg-password').value;

        const res = await fetch('/api/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, email, password })
        });
        const data = await res.json();
        if (res.ok) {
            localStorage.setItem('kinosphere_token', data.token);
            loadUserWatchlist();
        } else {
            errEl.textContent = Array.isArray(data.detail) ? 'Проверьте длину полей (пароль от 4 символов)' : data.detail;
        }
    });

    logoutBtn.addEventListener('click', () => {
        localStorage.removeItem('kinosphere_token');
        loadUserWatchlist();
    });

    loadUserWatchlist();
}

/* 5. Форма обратной связи (contacts.html) */
function initFeedbackForm() {
    const form = document.getElementById('feedback-form');
    if (!form) return;

    form.addEventListener('submit', (event) => {
        event.preventDefault();
        const nameInput = document.getElementById('username');
        const emailInput = document.getElementById('useremail');
        const messageInput = document.getElementById('usermessage');
        const resultBanner = document.getElementById('form-result');

        let isValid = true;
        resultBanner.classList.add('hidden');

        if (nameInput.value.trim().length < 2) {
            document.getElementById('error-name').textContent = 'Введите имя (минимум 2 символа)';
            isValid = false;
        } else {
            document.getElementById('error-name').textContent = '';
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.value.trim())) {
            document.getElementById('error-email').textContent = 'Введите корректный адрес электронной почты';
            isValid = false;
        } else {
            document.getElementById('error-email').textContent = '';
        }

        if (messageInput.value.trim().length < 10) {
            document.getElementById('error-message').textContent = 'Сообщение должно содержать не менее 10 символов';
            isValid = false;
        } else {
            document.getElementById('error-message').textContent = '';
        }

        if (isValid) {
            resultBanner.textContent = `Спасибо, ${nameInput.value.trim()}! Ваше сообщение принято.`;
            resultBanner.classList.remove('hidden');
            form.reset();
        }
    });
}

/* 6. Погода Open-Meteo (contacts.html) */
async function loadWeatherApi() {
    const statusEl = document.getElementById('weather-status');
    const contentEl = document.getElementById('weather-content');
    if (!statusEl || !contentEl) return;

    const host = ['api', 'open-meteo', 'com'].join('.');
    const path = ['v1', 'forecast'].join('/');
    const fullUrl = 'https://' + host + '/' + path + '?latitude=59.93&longitude=30.31&current_weather=true';

    try {
        const response = await fetch(fullUrl);
        if (!response.ok) throw new Error();
        const data = await response.json();
        const temp = data.current_weather.temperature;
        const wind = data.current_weather.windspeed;

        statusEl.classList.add('hidden');
        contentEl.classList.remove('hidden');
        contentEl.innerHTML = `
            <p><strong>Температура сейчас:</strong> ${temp > 0 ? '+' + temp : temp} °C</p>
            <p><strong>Скорость ветра:</strong> ${wind} км/ч</p>
        `;
    } catch {
        statusEl.textContent = 'Не удалось загрузить данные о погоде.';
        statusEl.className = 'api-status-error';
    }
}
