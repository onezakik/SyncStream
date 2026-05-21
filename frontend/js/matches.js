// matches.js - обновленная версия с реальными данными

const sportNames = {
    football: { emoji: '⚽', name: 'Футбол', color: '#2e7d32' },
    hockey: { emoji: '🏒', name: 'Хоккей', color: '#1565c0' },
    basketball: { emoji: '🏀', name: 'Баскетбол', color: '#e65100' },
    tennis: { emoji: '🎾', name: 'Теннис', color: '#c62828' },
    esports: { emoji: '🎮', name: 'Киберспорт', color: '#9c27b0' }
};

let currentSport = 'all';
let allMatches = [];

// Загрузка страницы
document.addEventListener('DOMContentLoaded', () => {
    loadMatches();
    setupFilters();
    startAutoRefresh();
});

function setupFilters() {
    const filters = document.querySelectorAll('.filter-btn');
    filters.forEach(btn => {
        btn.addEventListener('click', () => {
            filters.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentSport = btn.dataset.sport;
            renderMatches();
        });
    });
}

async function loadMatches() {
    const matchesList = document.getElementById('matchesList');
    matchesList.innerHTML = '<div class="loading-matches">🔄 Загрузка расписания...</div>';
    
    try {
        const response = await fetch('/api/matches');
        const data = await response.json();
        
        if (data.matches && data.matches.length > 0) {
            allMatches = data.matches;
            renderMatches();
        } else {
            matchesList.innerHTML = '<div class="no-matches">😕 Нет доступных матчей на сегодня</div>';
        }
    } catch (error) {
        console.error('Ошибка загрузки матчей:', error);
        matchesList.innerHTML = '<div class="no-matches">❌ Ошибка загрузки данных. Проверьте подключение к серверу.</div>';
    }
}

function renderMatches() {
    const matchesList = document.getElementById('matchesList');
    
    let filteredMatches = allMatches;
    if (currentSport !== 'all') {
        filteredMatches = allMatches.filter(m => m.sport === currentSport);
    }
    
    if (filteredMatches.length === 0) {
        matchesList.innerHTML = '<div class="no-matches">😕 Нет матчей на выбранный спорт</div>';
        return;
    }
    
    matchesList.innerHTML = filteredMatches.map(match => {
        const sportInfo = sportNames[match.sport] || sportNames.football;
        const matchStatus = getMatchStatus(match.date);
        const isLive = match.status === 'LIVE' || match.status === 'IN_PLAY';
        
        return `
            <div class="match-card" data-match-id="${match.id}">
                <div class="match-info">
                    <span class="match-sport" style="background: ${sportInfo.color}">
                        ${sportInfo.emoji} ${sportInfo.name}
                    </span>
                    <div class="match-teams">${escapeHtml(match.teams)}</div>
                    <div class="match-league">${escapeHtml(match.league)}</div>
                    <div class="match-time">
                        ${isLive ? '🔴 LIVE' : `⏰ ${matchStatus}`}
                    </div>
                    ${match.venue ? `<div class="match-venue">🏟️ ${escapeHtml(match.venue)}</div>` : ''}
                </div>
                ${renderMatchButton(match, isLive)}
            </div>
        `;
    }).join('');
}

function getMatchStatus(date) {
    if (!date) return 'Дата неизвестна';
    
    const matchDate = new Date(date);
    const now = new Date();
    const diffMs = matchDate - now;
    const diffMinutes = Math.floor(diffMs / (1000 * 60));
    
    if (diffMs < 0) {
        return 'Матч завершен';
    } else if (diffMinutes < 60) {
        return `Скоро начнется (через ${diffMinutes} мин)`;
    } else if (diffMinutes < 1440) {
        const hours = Math.floor(diffMinutes / 60);
        return `Сегодня, ${matchDate.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })} (через ${hours} ч)`;
    } else {
        const days = Math.floor(diffMinutes / 1440);
        return `${matchDate.toLocaleDateString('ru-RU')} в ${matchDate.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })} (через ${days} д)`;
    }
}

function renderMatchButton(match, isLive) {
    const now = new Date();
    const matchDate = new Date(match.date);
    const diffMinutes = Math.floor((matchDate - now) / (1000 * 60));
    
    // Если матч уже идет или начался менее 30 минут назад
    if (isLive || diffMinutes < 30) {
        if (match.streamUrl) {
            return `<button class="match-watch-btn live" onclick="watchMatch('${match.streamUrl}', '${escapeHtml(match.teams).replace(/'/g, "\\'")}')">
                        🔴 Смотреть сейчас →
                    </button>`;
        } else {
            return `<button class="match-watch-btn" disabled style="background:#555; cursor:not-allowed;">
                        ⏳ Стрим недоступен
                    </button>`;
        }
    } 
    // Если матч еще не начался
    else {
        return `<button class="match-watch-btn" onclick="scheduleReminder('${match.id}', '${escapeHtml(match.teams).replace(/'/g, "\\'")}')">
                    🔔 Напомнить
                </button>`;
    }
}

function scheduleReminder(matchId, matchTitle) {
    // Сохраняем напоминание в localStorage
    const reminders = JSON.parse(localStorage.getItem('matchReminders') || '[]');
    
    if (!reminders.includes(matchId)) {
        reminders.push(matchId);
        localStorage.setItem('matchReminders', JSON.stringify(reminders));
        alert(`🔔 Напоминание о матче "${matchTitle}" установлено!`);
    } else {
        alert(`ℹ️ Напоминание о матче "${matchTitle}" уже установлено`);
    }
}

function watchMatch(streamUrl, matchTitle) {
    // Проверяем, есть ли активные комнаты для этого матча
    checkExistingRoomsForMatch(matchTitle, streamUrl);
}

async function checkExistingRoomsForMatch(matchTitle, streamUrl) {
    try {
        const response = await fetch('/api/rooms/list');
        const data = await response.json();
        
        // Ищем комнаты с похожим названием матча
        const relatedRooms = data.rooms.filter(room => 
            room.title && room.title.toLowerCase().includes(matchTitle.toLowerCase())
        );
        
        if (relatedRooms.length > 0) {
            // Предлагаем присоединиться к существующей комнате
            const roomList = relatedRooms.map(r => 
                `${r.title} (${r.viewers} зрителей) - код: ${r.id}`
            ).join('\n');
            
            const useExisting = confirm(
                `Найдены активные комнаты для этого матча:\n${roomList}\n\n` +
                `Хотите присоединиться к существующей комнате?\n` +
                `"OK" - присоединиться, "Отмена" - создать новую`
            );
            
            if (useExisting) {
                const roomId = prompt('Введите код комнаты из списка выше:');
                if (roomId) {
                    window.location.href = `/room.html?roomId=${roomId.toUpperCase()}`;
                }
                return;
            }
        }
        
        // Создаем новую комнату
        localStorage.setItem('pendingStreamUrl', streamUrl);
        localStorage.setItem('pendingStreamTitle', matchTitle);
        window.location.href = '/';
        
    } catch (error) {
        console.error('Ошибка проверки комнат:', error);
        // Fallback - просто создаем новую комнату
        localStorage.setItem('pendingStreamUrl', streamUrl);
        localStorage.setItem('pendingStreamTitle', matchTitle);
        window.location.href = '/';
    }
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function startAutoRefresh() {
    // Обновляем расписание каждые 5 минут
    setInterval(() => {
        loadMatches();
    }, 5 * 60 * 1000);
}

// Экспорт для глобального доступа
window.watchMatch = watchMatch;
window.scheduleReminder = scheduleReminder;