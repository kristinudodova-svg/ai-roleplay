const $ = (selector) => document.querySelector(selector);
const storage = {
  get(key, fallback) { try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }
};

const starterCharacters = [
  { id: 'starter-elvira', name: 'Эльвира', genre: 'Тёмное фэнтези', tagline: 'Хранительница древнего леса', personality: 'Таинственная, мудрая и осторожная. Говорит образно, но не многословно.', history: 'Эльвира — лесная магичка, которая много лет охраняет перевал и скрывает его древнюю тайну.', scene: 'Ночь опустилась над перевалом. Эльвира выходит из тумана, придерживая руку на рукояти лука. «Ты долго шёл. Что привело тебя в мой лес?»', image: '' },
  { id: 'starter-alex', name: 'Алекс', genre: 'Детектив', tagline: 'Напарник в загадочном расследовании', personality: 'Сдержанный, наблюдательный и остроумный. Не доверяет очевидным ответам.', history: 'Бывший следователь Алекс ведёт собственное расследование исчезновения, которое полиция давно закрыла.', scene: 'Дождь стучит в окна маленького кафе. Алекс кладёт перед вами папку с фотографиями: «Хорошо, что ты пришёл. Посмотри на это».', image: '' },
  { id: 'starter-kaori', name: 'Каори', genre: 'Научная фантастика', tagline: 'Пилот потерпевшего аварию корабля', personality: 'Смелая, находчивая и упрямая. Прячет тревогу за шутками.', history: 'Каори — пилот исследовательского корабля, оказавшегося за пределами известных маршрутов.', scene: 'Станция дрожит от очередного удара. Каори протягивает вам шлем: «Если хотим выбраться, придётся довериться друг другу».', image: '' }
];
let characters = storage.get('ai-characters', []);
let profile = storage.get('ai-profile', { name: '', bio: '', image: '' });
let activeCharacter = null;
let selectedGenre = 'Все';
let currentView = 'catalog';
let characterImage = '';
let profileImage = '';
let isSending = false;

function escapeHtml(value = '') { const node = document.createElement('span'); node.textContent = String(value); return node.innerHTML; }
function allCharacters() { return [...starterCharacters, ...characters]; }
function toast(message) { const region = $('#toastRegion'); if (!region) return; region.textContent = message; region.classList.add('visible'); clearTimeout(toast.timer); toast.timer = setTimeout(() => region.classList.remove('visible'), 3200); }
function showDialog(id) { const dialog = document.getElementById(id); if (dialog?.showModal) dialog.showModal(); else dialog?.setAttribute('open', ''); }
function closeDialog(id) { const dialog = document.getElementById(id); if (dialog?.close) dialog.close(); else dialog?.removeAttribute('open'); }
function imageStyle(src) { return src ? ` style="background-image:url('${escapeHtml(src)}')"` : ''; }
function renderProfile() {
  const name = profile.name || 'Мой профиль';
  $('#sidebarName').textContent = name;
  $('#sidebarAvatar').textContent = profile.image ? '' : (profile.name ? profile.name.trim().charAt(0).toUpperCase() : 'Я');
  $('#sidebarAvatar').style.backgroundImage = profile.image ? `url("${profile.image}")` : '';
}
function visibleCharacters() {
  const query = $('#searchInput').value.trim().toLocaleLowerCase('ru');
  return allCharacters().filter((character) => {
    const matchesGenre = selectedGenre === 'Все' || character.genre === selectedGenre;
    const matchesQuery = `${character.name} ${character.genre} ${character.tagline}`.toLocaleLowerCase('ru').includes(query);
    const matchesView = currentView !== 'favorites' || storage.get('ai-favorites', []).includes(character.id);
    const matchesChats = currentView !== 'chats' || Boolean(storage.get(`ai-chat-${character.id}`, []).length);
    return matchesGenre && matchesQuery && matchesView && matchesChats;
  });
}
function renderFilters() {
  const genres = ['Все', ...new Set(allCharacters().map((character) => character.genre))];
  $('#genreFilters').innerHTML = genres.map((genre) => `<button class="filter-chip ${selectedGenre === genre ? 'selected' : ''}" data-genre="${escapeHtml(genre)}">${escapeHtml(genre)}</button>`).join('');
}
function renderCatalog() {
  renderFilters();
  const items = visibleCharacters();
  $('#characterGrid').innerHTML = items.map((character) => {
    const favorite = storage.get('ai-favorites', []).includes(character.id);
    return `<article class="character-card" data-open-character="${escapeHtml(character.id)}" tabindex="0" role="button" aria-label="Открыть чат с ${escapeHtml(character.name)}">
      <div class="character-art"${imageStyle(character.image)}>${character.image ? '' : '<span>���</span>'}<button class="favorite-button ${favorite ? 'is-favorite' : ''}" data-favorite="${escapeHtml(character.id)}" aria-label="${favorite ? 'Убрать из' : 'Добавить в'} избранное">${favorite ? '♥' : '♡'}</button></div>
      <div class="character-info"><span class="genre-label">${escapeHtml(character.genre)}</span><h2>${escapeHtml(character.name)}</h2><p>${escapeHtml(character.tagline || character.personality)}</p><button class="start-chat" data-open-character="${escapeHtml(character.id)}">Начать историю <span>→</span></button></div>
    </article>`;
  }).join('');
  $('#catalogEmpty').classList.toggle('hidden', items.length !== 0);
  $('#characterGrid').classList.toggle('hidden', items.length === 0);
  $('#catalogTitle').textContent = currentView === 'favorites' ? 'Избранные персонажи' : currentView === 'chats' ? 'Мои диалоги' : 'Выберите персонажа';
  document.querySelectorAll('.nav-item').forEach((button) => button.classList.toggle('active', button.dataset.view === currentView));
}
function chatKey(id) { return `ai-chat-${id}`; }
function renderMessages() {
  if (!activeCharacter) return;
  let messages = storage.get(chatKey(activeCharacter.id), []);
  if (!messages.length) messages = [{ role: 'assistant', content: activeCharacter.scene }];
  $('#messages').innerHTML = messages.map((message) => `<div class="message ${message.role === 'user' ? 'user-message' : 'bot-message'}">${escapeHtml(message.content)}</div>`).join('');
  $('#messages').scrollTop = $('#messages').scrollHeight;
}
function openChat(id) {
  const character = allCharacters().find((item) => item.id === id);
  if (!character) return;
  activeCharacter = character;
  $('#catalogView').classList.add('hidden');
  $('#chatView').classList.add('visible');
  $('#chatName').textContent = character.name;
  $('#chatCharacterPanel').innerHTML = `<div class="chat-portrait"${imageStyle(character.image)}>${character.image ? '' : '✦'}</div><span class="genre-label">${escapeHtml(character.genre)}</span><h2>${escapeHtml(character.name)}</h2><p class="chat-tagline">${escapeHtml(character.tagline || '')}</p><p class="chat-personality">${escapeHtml(character.personality || '')}</p><div class="character-lore"><strong>История</strong><p>${escapeHtml(character.history || 'Персонаж с собственной историей.')}</p></div>`;
  renderMessages();
  $('#messageInput').focus();
}
function returnToCatalog() { activeCharacter = null; $('#chatView').classList.remove('visible'); $('#catalogView').classList.remove('hidden'); renderCatalog(); }
function readImage(file, callback) {
  if (!file) return;
  if (!file.type.startsWith('image/')) return toast('Выберите файл изображения.');
  if (file.size > 1_000_000) return toast('Изображение должно быть меньше 1 МБ.');
  const reader = new FileReader(); reader.onload = () => callback(String(reader.result)); reader.onerror = () => toast('Не удалось прочитать изображение.'); reader.readAsDataURL(file);
}
function setPreview(selector, image) { const preview = $(selector); preview.innerHTML = image ? `<img src="${image}" alt="Предпросмотр изображения">` : 'Нет изображения'; }
function saveCharacter(event) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  characters.push({ id: `user-${Date.now()}`, name: data.get('name').trim(), genre: data.get('genre'), tagline: data.get('tagline').trim(), personality: data.get('personality').trim(), history: data.get('history').trim(), scene: data.get('scene').trim(), image: characterImage });
  if (!storage.set('ai-characters', characters)) { characters.pop(); return toast('Не удалось сохранить персонажа. Попробуйте изображение поменьше.'); }
  event.currentTarget.reset(); characterImage = ''; setPreview('#characterPreview', ''); closeDialog('characterModal'); currentView = 'catalog'; renderCatalog(); toast('Персонаж создан. Нажмите на карточку, чтобы начать игру.');
}
function saveProfile(event) {
  event.preventDefault(); profile = { name: $('#profileNameInput').value.trim(), bio: $('#profileBioInput').value.trim(), image: profileImage };
  if (!storage.set('ai-profile', profile)) return toast('Не удалось сохранить профиль.');
  renderProfile(); closeDialog('profileModal'); toast('Профиль сохранён.');
}
function toggleFavorite(id) { const favorites = storage.get('ai-favorites', []); const updated = favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id]; storage.set('ai-favorites', updated); renderCatalog(); }
function addMessage(role, content) { const node = document.createElement('div'); node.className = `message ${role === 'user' ? 'user-message' : 'bot-message'}`; node.textContent = content; $('#messages').appendChild(node); $('#messages').scrollTop = $('#messages').scrollHeight; }
async function sendMessage(event) {
  event.preventDefault(); const input = $('#messageInput'); const text = input.value.trim();
  if (!text || !activeCharacter || isSending) return;
  const character = activeCharacter; const key = chatKey(character.id); const history = storage.get(key, []);
  if (!history.length) history.push({ role: 'assistant', content: character.scene });
  history.push({ role: 'user', content: text });
  input.value = ''; addMessage('user', text); isSending = true; $('#sendButton').disabled = true;
  const pending = document.createElement('div'); pending.className = 'message bot-message typing'; pending.textContent = `${character.name} печатает…`; $('#messages').appendChild(pending); $('#messages').scrollTop = $('#messages').scrollHeight;
  try {
    const response = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ character, profile, messages: history.slice(-24) }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `��шибка сервера (${response.status})`);
    if (activeCharacter?.id !== character.id) return;
    const reply = String(result.reply || '').trim(); if (!reply) throw new Error('ИИ прислал пустой ответ.');
    pending.remove(); history.push({ role: 'assistant', content: reply }); storage.set(key, history); addMessage('assistant', reply);
  } catch (error) {
    pending.remove();
    const message = location.protocol === 'file:' ? 'Для ответов ИИ откройте сайт через сервер: npm start, затем http://localhost:3000.' : `Не удалось получить ответ от ИИ: ${error.message}`;
    addMessage('assistant', message);
    history.pop(); storage.set(key, history);
  } finally { isSending = false; $('#sendButton').disabled = false; input.focus(); }
}

$('#createCharacterButton').addEventListener('click', () => showDialog('characterModal'));
$('#mobileCreateButton').addEventListener('click', () => showDialog('characterModal'));
$('#sidebarProfileButton').addEventListener('click', () => { $('#profileNameInput').value = profile.name || ''; $('#profileBioInput').value = profile.bio || ''; profileImage = profile.image || ''; setPreview('#profilePreview', profileImage); showDialog('profileModal'); });
$('#characterForm').addEventListener('submit', saveCharacter);
$('#profileForm').addEventListener('submit', saveProfile);
$('#characterForm [name="image"]').addEventListener('change', (event) => readImage(event.target.files[0], (image) => { characterImage = image; setPreview('#characterPreview', image); }));
$('#profileImageInput').addEventListener('change', (event) => readImage(event.target.files[0], (image) => { profileImage = image; setPreview('#profilePreview', image); }));
document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => closeDialog(button.dataset.close)));
document.querySelectorAll('dialog').forEach((dialog) => dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); }));
$('#characterGrid').addEventListener('click', (event) => {
  const favorite = event.target.closest('[data-favorite]');
  if (favorite) { event.stopPropagation(); toggleFavorite(favorite.dataset.favorite); return; }
  const opener = event.target.closest('[data-open-character]'); if (opener) openChat(opener.dataset.openCharacter);
});
$('#characterGrid').addEventListener('keydown', (event) => { if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.character-card')) { event.preventDefault(); openChat(event.target.dataset.openCharacter); } });
$('#genreFilters').addEventListener('click', (event) => { const chip = event.target.closest('[data-genre]'); if (chip) { selectedGenre = chip.dataset.genre; renderCatalog(); } });
$('#searchInput').addEventListener('input', renderCatalog);
document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => { currentView = button.dataset.view; returnToCatalog(); }));
$('#backButton').addEventListener('click', returnToCatalog);
$('#composer').addEventListener('submit', sendMessage);
$('#clearChatButton').addEventListener('click', () => { if (!activeCharacter || !confirm('Начать эту историю заново? Текущий диалог будет удалён.')) return; localStorage.removeItem(chatKey(activeCharacter.id)); renderMessages(); });
$('#messageInput').addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); $('#composer').requestSubmit(); } });
renderProfile(); renderCatalog();
