/**
 * Commute Planner App Logic
 */

const state = {
    home: localStorage.getItem('home_station'),
    work: localStorage.getItem('work_station'),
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
    recommendation: document.getElementById('recommendation-card')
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
}

function updateDate() {
    const now = new Date();
    const options = { weekday: 'long', day: 'numeric', month: 'long' };
    dom.dateDisplay.textContent = now.toLocaleDateString('en-CH', options);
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

dom.saveBtn.addEventListener('click', () => {
    const home = dom.homeInput.value.trim();
    const work = dom.workInput.value.trim();

    if (home && work) {
        localStorage.setItem('home_station', home);
        localStorage.setItem('work_station', work);
        state.home = home;
        state.work = work;
        showView('dashboard');
        refreshData();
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
    // Zurich Coords: 47.3769, 8.5417
    const url = `https://api.open-meteo.com/v1/forecast?latitude=47.3769&longitude=8.5417&hourly=precipitation_probability,precipitation&models=icon_seamless&forecast_days=1`;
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
    // Weather Logic
    const nextThreeHoursPrecip = weather.hourly.precipitation.slice(0, 3);
    const nextThreeHoursProb = weather.hourly.precipitation_probability.slice(0, 3);
    const rainProb = nextThreeHoursProb[0];
    const isRaining = nextThreeHoursPrecip.some(val => val > 0);

    // Create breakdown HTML
    let breakdownHtml = '<div class="weather-breakdown">';
    for (let i = 0; i < 3; i++) {
        const hour = i === 0 ? "Now" : `+${i}h`;
        const p = nextThreeHoursProb[i];
        const amt = nextThreeHoursPrecip[i];
        breakdownHtml += `
            <div class="breakdown-item">
                <span class="breakdown-time">${hour}</span>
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
