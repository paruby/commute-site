/**
 * Commute Planner App Logic
 */

const state = {
    home: localStorage.getItem('home_station'),
    work: localStorage.getItem('work_station'),
    homeCoords: JSON.parse(localStorage.getItem('home_coords')) || { lat: 47.3769, lon: 8.5417 },
    workCoords: JSON.parse(localStorage.getItem('work_coords')) || null,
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
            const fetchCoords = async (query) => {
                const url = `https://transport.opendata.ch/v1/locations?query=${encodeURIComponent(query)}`;
                const res = await fetch(url);
                const data = await res.json();
                const station = data.stations[0];
                if (station && station.coordinate) {
                    return {
                        lat: station.coordinate.x,
                        lon: station.coordinate.y
                    };
                }
                return null;
            };

            const [homeCoords, workCoords] = await Promise.all([
                fetchCoords(home),
                fetchCoords(work)
            ]);

            if (homeCoords) {
                localStorage.setItem('home_coords', JSON.stringify(homeCoords));
                state.homeCoords = homeCoords;
            }
            if (workCoords) {
                localStorage.setItem('work_coords', JSON.stringify(workCoords));
                state.workCoords = workCoords;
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
        const weatherTasks = [fetchWeather(state.homeCoords)];
        if (state.workCoords) {
            weatherTasks.push(fetchWeather(state.workCoords));
        }

        const [weatherHome, weatherWork, transit] = await Promise.all([
            ...weatherTasks,
            fetchTransit()
        ]);

        updateUI(weatherHome, weatherWork, transit);
    } catch (error) {
        console.error(error);
        dom.recommendation.innerHTML = `<p>Error loading data. Check your connection.</p>`;
    }
}

async function fetchWeather(coords) {
    if (!coords) return null;
    const { lat, lon } = coords;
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

function updateUI(weatherHome, weatherWork, transit) {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hour = String(now.getHours()).padStart(2, '0');
    const currentHourStr = `${year}-${month}-${day}T${hour}:00`;

    function getPrecipData(weather) {
        if (!weather) return null;
        const currentIndex = weather.hourly.time.indexOf(currentHourStr);
        const startIndex = currentIndex !== -1 ? currentIndex : 0;
        return {
            precip: weather.hourly.precipitation.slice(startIndex, startIndex + 3),
            prob: weather.hourly.precipitation_probability.slice(startIndex, startIndex + 3),
            times: weather.hourly.time.slice(startIndex, startIndex + 3)
        };
    }

    const homeData = getPrecipData(weatherHome);
    const workData = getPrecipData(weatherWork);

    function renderWeatherBreakdown(data, label) {
        if (!data) return '';
        let html = `<div class="weather-location-block">
            <div class="location-label">${label}</div>
            <div class="weather-breakdown">`;
        for (let i = 0; i < 3; i++) {
            const timeStr = data.times[i];
            const date = new Date(timeStr);
            const hourLabel = date.toLocaleTimeString('en-CH', { hour: '2-digit', minute: '2-digit', hour12: false });
            html += `
                <div class="breakdown-item">
                    <span class="breakdown-time">${hourLabel}</span>
                    <span class="breakdown-prob">${data.prob[i]}%</span>
                    <span class="breakdown-amt">${data.precip[i]}mm</span>
                </div>
            `;
        }
        html += '</div></div>';
        return html;
    }

    dom.weatherInfo.innerHTML = `
        <div class="weather-grid">
            ${renderWeatherBreakdown(homeData, 'Source')}
            ${renderWeatherBreakdown(workData, 'Destination')}
        </div>
        <div style="color: var(--text-secondary); font-size: 0.8rem; margin-top: 10px; text-align: center;">Precipitation Forecast</div>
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

    // Recommendation Logic (consider both locations)
    const isRainingHome = homeData ? homeData.precip.some(val => val > 0) : false;
    const probHome = homeData ? homeData.prob[0] : 0;
    const isRainingWork = workData ? workData.precip.some(val => val > 0) : false;
    const probWork = workData ? workData.prob[0] : 0;

    let recText = "";
    let recSub = "";
    let recIcon = "🚲";

    if (isRainingHome || probHome > 30 || isRainingWork || probWork > 30) {
        recIcon = "🚊";
        recText = "Take Public Transit";
        const rainLoc = (isRainingHome || probHome > 30) ? "your start" : "your destination";
        recSub = `It looks like rain at ${rainLoc}. The next SBB connection from ${state.home} is at ${new Date(connection.from.departure).toLocaleTimeString('en-CH', { hour: '2-digit', minute: '2-digit' })}.`;
    } else {
        recIcon = "🚲";
        recText = "Perfect for Cycling";
        recSub = `Dry skies at both ends for the next few hours. Enjoy the ride to ${state.work}!`;
    }

    dom.recommendation.innerHTML = `
        <div style="font-size: 3rem; margin-bottom: 10px;">${recIcon}</div>
        <h2 style="font-size: 1.5rem; margin-bottom: 10px;">${recText}</h2>
        <p style="color: var(--text-secondary); line-height: 1.5;">${recSub}</p>
    `;
}

init();
