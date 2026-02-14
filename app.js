/**
 * Commute Planner App Logic
 */

const state = {
    home: localStorage.getItem('home_station'),
    work: localStorage.getItem('work_station'),
    homeCoords: JSON.parse(localStorage.getItem('home_coords')) || { lat: 47.3769, lon: 8.5417 },
    currentView: 'dashboard'
};

const dom = {
    onboarding: document.getElementById('onboarding'),
    dashboard: document.getElementById('dashboard'),
    homeInput: document.getElementById('home-station'),
    workInput: document.getElementById('work-station'),
    saveBtn: document.getElementById('save-settings'),
    dateDisplay: document.getElementById('date-display'),
    navBtns: document.querySelectorAll('.nav-btn'),
    weatherInfo: document.getElementById('weather-info'),
    transitInfo: document.getElementById('transit-info'),
    recommendation: document.getElementById('recommendation-card'),
    homeSuggestions: document.getElementById('home-suggestions'),
    workSuggestions: document.getElementById('work-suggestions')
};

// --- Initialization ---

function init() {
    updateDate();
    registerServiceWorker();

    if (!state.home || !state.work) {
        showView('onboarding');
    } else {
        showView('dashboard');
        refreshData();
    }
    setupAutocomplete();
}

function updateDate() {
    const now = new Date();
    const options = { weekday: 'long', day: 'numeric', month: 'long' };
    dom.dateDisplay.textContent = now.toLocaleDateString('en-CH', options);
}

function setupAutocomplete() {
    const setup = (input, container) => {
        let debounceTimer;

        input.addEventListener('input', () => {
            clearTimeout(debounceTimer);
            const query = input.value.trim();

            if (query.length < 2) {
                container.classList.add('hidden');
                return;
            }

            debounceTimer = setTimeout(async () => {
                try {
                    const url = `https://transport.opendata.ch/v1/locations?query=${encodeURIComponent(query)}&type=station`;
                    const res = await fetch(url);
                    const data = await res.json();
                    renderSuggestions(data.stations, container, input);
                } catch (error) {
                    console.error('Autocomplete error:', error);
                }
            }, 300);
        });

        // Close on click outside
        document.addEventListener('click', (e) => {
            if (!container.contains(e.target) && e.target !== input) {
                container.classList.add('hidden');
            }
        });
    };

    setup(dom.homeInput, dom.homeSuggestions);
    setup(dom.workInput, dom.workSuggestions);
}

function renderSuggestions(stations, container, input) {
    if (!stations || stations.length === 0) {
        container.classList.add('hidden');
        return;
    }

    container.innerHTML = stations.map(station => `
        <div class="suggestion-item" data-name="${station.name}">
            <span class="station-name">${station.name}</span>
            <span class="station-meta">${station.type ? (station.type === 'station' ? 'Station' : station.type) : 'Stop'}</span>
        </div>
    `).join('');

    container.classList.remove('hidden');

    container.querySelectorAll('.suggestion-item').forEach(item => {
        item.addEventListener('click', () => {
            input.value = item.dataset.name;
            container.classList.add('hidden');
        });
    });
}

function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js')
            .catch(err => console.log('SW registration failed:', err));
    }
}

// --- View Management ---

function showView(viewName) {
    state.currentView = viewName;

    // Toggle Sections
    dom.onboarding.classList.toggle('hidden', viewName !== 'onboarding');
    dom.dashboard.classList.toggle('hidden', viewName !== 'dashboard');

    // Update Nav
    dom.navBtns.forEach(btn => {
        btn.classList.toggle('active', btn.dataset.view === viewName);
    });
}

// --- Event Listeners ---

dom.saveBtn.addEventListener('click', async () => {
    const home = dom.homeInput.value.trim();
    const work = dom.workInput.value.trim();

    if (home && work) {
        dom.saveBtn.disabled = true;
        dom.saveBtn.textContent = 'Searching stations...';

        try {
            // Fetch coordinates for home station
            const locUrl = `https://transport.opendata.ch/v1/locations?query=${encodeURIComponent(home)}`;
            const locRes = await fetch(locUrl);
            const locData = await locRes.json();
            const station = locData.stations[0];

            if (station && station.coordinate) {
                const coords = {
                    lat: station.coordinate.x,
                    lon: station.coordinate.y
                };
                localStorage.setItem('home_coords', JSON.stringify(coords));
                state.homeCoords = coords;
            }

            localStorage.setItem('home_station', home);
            localStorage.setItem('work_station', work);
            state.home = home;
            state.work = work;
            showView('dashboard');
            refreshData();
        } catch (error) {
            console.error('Error saving stations:', error);
            alert('Could not find station. Please try again.');
        } finally {
            dom.saveBtn.disabled = false;
            dom.saveBtn.textContent = "Let's Go";
        }
    } else {
        alert('Please enter both stations');
    }
});

dom.navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        showView(btn.dataset.view);
    });
});

// --- Data Fetching ---

async function refreshData() {
    dom.recommendation.innerHTML = `<div class="loader"></div><p>Calculating morning strategy for ${state.home}...</p>`;

    try {
        const [weather, transit] = await Promise.all([
            fetchWeather(),
            fetchTransit()
        ]);

        updateUI(weather, transit);
    } catch (error) {
        console.error(error);
        dom.recommendation.innerHTML = `<p>Error loading data. Check your connection.</p>`;
    }
}

async function fetchWeather() {
    // Open-Meteo with ICON-CH (MeteoSuisse model)
    const { lat, lon } = state.homeCoords;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=precipitation_probability,precipitation&models=icon_seamless&forecast_days=2&timezone=auto`;
    const res = await fetch(url);
    const data = await res.json();
    return data;
}

async function fetchTransit() {
    // transport.opendata.ch for SBB connections
    const url = `https://transport.opendata.ch/v1/connections?from=${encodeURIComponent(state.home)}&to=${encodeURIComponent(state.work)}&limit=3`;
    const res = await fetch(url);
    const data = await res.json();
    return data;
}

function updateUI(weather, transit) {
    // Weather Logic: Find current hour index
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hour = String(now.getHours()).padStart(2, '0');
    const currentHourStr = `${year}-${month}-${day}T${hour}:00`;

    const currentIndex = weather.hourly.time.indexOf(currentHourStr);
    const startIndex = currentIndex !== -1 ? currentIndex : 0;

    const nextThreeHoursPrecip = weather.hourly.precipitation.slice(startIndex, startIndex + 3);
    const nextThreeHoursProb = weather.hourly.precipitation_probability.slice(startIndex, startIndex + 3);
    const rainProb = nextThreeHoursProb[0] || 0;
    const isRaining = nextThreeHoursPrecip.some(val => val > 0);

    // Create breakdown HTML
    let breakdownHtml = '<div class="weather-breakdown">';
    for (let i = 0; i < 3; i++) {
        const timeStr = weather.hourly.time[startIndex + i];
        const date = new Date(timeStr);
        const hourLabel = date.toLocaleTimeString('en-CH', { hour: '2-digit', minute: '2-digit', hour12: false });

        const p = nextThreeHoursProb[i];
        const amt = nextThreeHoursPrecip[i];
        breakdownHtml += `
            <div class="breakdown-item">
                <span class="breakdown-time">${hourLabel}</span>
                <span class="breakdown-prob">${p}%</span>
                <span class="breakdown-amt">${amt}mm</span>
            </div>
        `;
    }
    breakdownHtml += '</div>';

    dom.weatherInfo.innerHTML = `
        <div style="font-size: 1.5rem; font-weight: 700; margin-bottom: 10px;">${rainProb}%</div>
        ${breakdownHtml}
        <div style="color: var(--text-secondary); font-size: 0.8rem; margin-top: 10px;">Precipitation Forecast</div>
    `;

    // Transit Logic
    const connection = transit.connections[0];
    if (connection) {
        const depTime = new Date(connection.from.departure);
        const depStr = depTime.toLocaleTimeString('en-CH', { hour: '2-digit', minute: '2-digit' });
        const arrTime = new Date(connection.to.arrival);
        const arrStr = arrTime.toLocaleTimeString('en-CH', { hour: '2-digit', minute: '2-digit' });
        dom.transitInfo.innerHTML = `
            <div style="font-size: 1.5rem; font-weight: 700;">${depStr} → ${arrStr}</div>
            <div style="color: var(--text-secondary); font-size: 0.8rem; margin-top: 5px;">
                ${connection.from.station.name} <br> to ${connection.to.station.name}
            </div>
        `;
    }

    // Recommendation Logic
    let recText = "";
    let recSub = "";
    let recIcon = "🚲";

    if (isRaining || rainProb > 30) {
        recIcon = "🚊";
        recText = "Take Public Transit";
        recSub = `It looks like rain in Zurich. The next SBB connection from ${state.home} is at ${new Date(connection.from.departure).toLocaleTimeString('en-CH', { hour: '2-digit', minute: '2-digit' })}.`;
    } else {
        recIcon = "🚲";
        recText = "Perfect for Cycling";
        recSub = `Dry skies for the next few hours. Enjoy the ride to ${state.work}!`;
    }

    dom.recommendation.innerHTML = `
        <div style="font-size: 3rem; margin-bottom: 10px;">${recIcon}</div>
        <h2 style="font-size: 1.5rem; margin-bottom: 10px;">${recText}</h2>
        <p style="color: var(--text-secondary); line-height: 1.5;">${recSub}</p>
    `;
}

init();
