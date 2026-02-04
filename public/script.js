const socket = io();

// ============================================
// STATE MANAGEMENT
// ============================================
const state = {
    username: '',
    currentGroup: '',
    isRecording: false,
    autoPlayVoice: false,
    notificationsEnabled: false,
    soundEnabled: true,
    mediaRecorder: null,
    audioChunks: [],
    recordingStartTime: 0,
    typingTimeout: null,
    contextMenuTarget: null,
    recentGroups: JSON.parse(localStorage.getItem('recentGroups') || '[]')
};

// ============================================
// DOM ELEMENTS
// ============================================
const elements = {
    // Modals
    welcomeModal: document.getElementById('welcomeModal'),
    usernameModal: document.getElementById('usernameModal'),
    startChat: document.getElementById('startChat'),
    settingsModal: document.getElementById('settingsModal'),
    settingsBtn: document.getElementById('settingsBtn'),
    
    // Group selection
    groupSelection: document.getElementById('groupSelection'),
    groupNameInput: document.getElementById('groupNameInput'),
    joinGroupBtn: document.getElementById('joinGroupBtn'),
    recentGroupsList: document.getElementById('recentGroupsList'),
    
    // Chat area
    chatArea: document.getElementById('chatArea'),
    messagesContainer: document.getElementById('messagesContainer'),
    messagesList: document.getElementById('messagesList'),
    currentGroup: document.getElementById('currentGroup'),
    onlineCount: document.getElementById('onlineCount'),
    backBtn: document.getElementById('backBtn'),
    
    // Message input
    messageForm: document.getElementById('messageForm'),
    messageInput: document.getElementById('messageInput'),
    sendBtn: document.getElementById('sendBtn'),
    voiceBtn: document.getElementById('voiceBtn'),
    emojiPickerBtn: document.getElementById('emojiPickerBtn'),
    toolbar: document.getElementById('toolbar'),
    
    // Recording
    recordingPanel: document.getElementById('recordingPanel'),
    recordingTimer: document.getElementById('recordingTimer'),
    stopRecordBtn: document.getElementById('stopRecordBtn'),
    cancelRecordBtn: document.getElementById('cancelRecordBtn'),
    
    // Settings
    autoPlayToggle: document.getElementById('autoPlayToggle'),
    notificationsToggle: document.getElementById('notificationsToggle'),
    soundToggle: document.getElementById('soundToggle'),
    
    // Other
    typingIndicator: document.getElementById('typingIndicator'),
    contextMenu: document.getElementById('contextMenu'),
    onlineUsersList: document.getElementById('onlineUsersList')
};

// ============================================
// INITIALIZATION
// ============================================
async function init() {
    // Demander la permission pour les notifications
    if ('Notification' in window && Notification.permission === 'default') {
        const permission = await Notification.requestPermission();
        state.notificationsEnabled = permission === 'granted';
        elements.notificationsToggle.checked = state.notificationsEnabled;
    }
    
    // Charger les paramètres sauvegardés
    loadSettings();
    
    // Initialiser le micro
    await initMicrophone();
    
    // Afficher les groupes récents
    renderRecentGroups();
    
    // Attacher les événements
    attachEventListeners();
}

// ============================================
// MICROPHONE SETUP
// ============================================
async function initMicrophone() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                sampleRate: 44100
            } 
        });
        
        state.mediaRecorder = new MediaRecorder(stream, {
            mimeType: 'audio/webm;codecs=opus'
        });
        
        state.mediaRecorder.ondataavailable = (e) => {
            if (e.data.size > 0) {
                state.audioChunks.push(e.data);
            }
        };
        
        state.mediaRecorder.onstop = handleRecordingStop;
        
        console.log('✅ Microphone initialisé');
    } catch (err) {
        console.error('❌ Erreur microphone:', err);
        showNotification('Microphone inaccessible', 'error');
    }
}

// ============================================
// EVENT LISTENERS
// ============================================
function attachEventListeners() {
    // Bienvenue
    elements.startChat.addEventListener('click', handleStartChat);
    elements.usernameModal.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleStartChat();
    });
    
    // Groupes
    elements.joinGroupBtn.addEventListener('click', handleJoinGroup);
    elements.groupNameInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleJoinGroup();
    });
    elements.backBtn.addEventListener('click', handleBackToGroups);
    
    // Messages
    elements.messageForm.addEventListener('submit', handleSendMessage);
    elements.messageInput.addEventListener('input', handleTyping);
    elements.emojiPickerBtn.addEventListener('click', toggleToolbar);
    
    // Emojis rapides
    document.querySelectorAll('.emoji-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            elements.messageInput.value += e.target.dataset.emoji;
            elements.messageInput.focus();
        });
    });
    
    // Enregistrement vocal
    elements.voiceBtn.addEventListener('click', startRecording);
    elements.stopRecordBtn.addEventListener('click', stopRecording);
    elements.cancelRecordBtn.addEventListener('click', cancelRecording);
    
    // Paramètres
    elements.settingsBtn.addEventListener('click', () => {
        elements.settingsModal.classList.add('active');
    });
    
    document.querySelectorAll('.close-modal').forEach(btn => {
        btn.addEventListener('click', () => {
            elements.settingsModal.classList.remove('active');
        });
    });
    
    elements.autoPlayToggle.addEventListener('change', (e) => {
        state.autoPlayVoice = e.target.checked;
        saveSettings();
        socket.emit('update-settings', { autoPlayVoice: state.autoPlayVoice });
    });
    
    elements.notificationsToggle.addEventListener('change', (e) => {
        state.notificationsEnabled = e.target.checked;
        saveSettings();
    });
    
    elements.soundToggle.addEventListener('change', (e) => {
        state.soundEnabled = e.target.checked;
        saveSettings();
    });
    
    // Context menu
    document.addEventListener('click', () => {
        elements.contextMenu.style.display = 'none';
    });
    
    elements.contextMenu.querySelectorAll('button').forEach(btn => {
        btn.addEventListener('click', handleContextMenuAction);
    });
    
    // Fermer les modals en cliquant à l'extérieur
    elements.settingsModal.addEventListener('click', (e) => {
        if (e.target === elements.settingsModal) {
            elements.settingsModal.classList.remove('active');
        }
    });
}

// ============================================
// CHAT FLOW
// ============================================
function handleStartChat() {
    const username = elements.usernameModal.value.trim();
    if (!username) {
        showNotification('Veuillez entrer votre nom', 'error');
        return;
    }
    
    if (username.length < 2) {
        showNotification('Le nom doit contenir au moins 2 caractères', 'error');
        return;
    }
    
    state.username = username;
    elements.welcomeModal.classList.remove('active');
    
    // Sauvegarder le nom
    localStorage.setItem('username', username);
}

function handleJoinGroup() {
    const groupName = elements.groupNameInput.value.trim();
    
    if (!groupName) {
        showNotification('Entrez un nom de groupe', 'error');
        return;
    }
    
    if (groupName.length < 2) {
        showNotification('Le nom du groupe doit contenir au moins 2 caractères', 'error');
        return;
    }
    
    state.currentGroup = groupName;
    
    // Rejoindre le groupe
    socket.emit('join-group', { 
        groupName: state.currentGroup, 
        username: state.username 
    });
    
    // Ajouter aux groupes récents
    addToRecentGroups(groupName);
    
    // Afficher le chat
    elements.groupSelection.classList.remove('active');
    elements.chatArea.classList.add('active');
    elements.currentGroup.textContent = groupName;
    elements.backBtn.style.display = 'block';
    
    // Vider l'input
    elements.groupNameInput.value = '';
    
    // Focus sur l'input de message
    elements.messageInput.focus();
}

function handleBackToGroups() {
    elements.chatArea.classList.remove('active');
    elements.groupSelection.classList.add('active');
    elements.backBtn.style.display = 'none';
    elements.currentGroup.textContent = 'Aucun groupe';
    elements.onlineCount.textContent = 'Hors ligne';
    
    // Vider les messages
    elements.messagesList.innerHTML = '';
    state.currentGroup = '';
}

function addToRecentGroups(groupName) {
    // Retirer si déjà présent
    state.recentGroups = state.recentGroups.filter(g => g !== groupName);
    
    // Ajouter au début
    state.recentGroups.unshift(groupName);
    
    // Limiter à 5 groupes
    if (state.recentGroups.length > 5) {
        state.recentGroups.pop();
    }
    
    // Sauvegarder
    localStorage.setItem('recentGroups', JSON.stringify(state.recentGroups));
    
    // Re-render
    renderRecentGroups();
}

function renderRecentGroups() {
    if (state.recentGroups.length === 0) {
        elements.recentGroupsList.innerHTML = '<li style="text-align: center; color: var(--text-tertiary); padding: var(--spacing-lg);">Aucun groupe récent</li>';
        return;
    }
    
    elements.recentGroupsList.innerHTML = state.recentGroups.map(group => `
        <li onclick="quickJoinGroup('${group}')">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 12px;">
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>
            </svg>
            ${group}
        </li>
    `).join('');
}

function quickJoinGroup(groupName) {
    elements.groupNameInput.value = groupName;
    handleJoinGroup();
}

// ============================================
// MESSAGING
// ============================================
function handleSendMessage(e) {
    e.preventDefault();
    
    const message = elements.messageInput.value.trim();
    
    if (!message) return;
    if (!state.currentGroup) {
        showNotification('Rejoignez un groupe d\'abord', 'error');
        return;
    }
    
    socket.emit('chat-message', {
        username: state.username,
        message,
        group: state.currentGroup
    });
    
    elements.messageInput.value = '';
    elements.toolbar.style.display = 'none';
    
    // Arrêter l'indicateur de frappe
    socket.emit('typing', { 
        group: state.currentGroup, 
        username: state.username, 
        isTyping: false 
    });
}

function handleTyping() {
    if (!state.currentGroup) return;
    
    // Envoyer l'événement de frappe
    socket.emit('typing', { 
        group: state.currentGroup, 
        username: state.username, 
        isTyping: true 
    });
    
    // Arrêter après 2 secondes d'inactivité
    clearTimeout(state.typingTimeout);
    state.typingTimeout = setTimeout(() => {
        socket.emit('typing', { 
            group: state.currentGroup, 
            username: state.username, 
            isTyping: false 
        });
    }, 2000);
}

function toggleToolbar() {
    const isVisible = elements.toolbar.style.display === 'flex';
    elements.toolbar.style.display = isVisible ? 'none' : 'flex';
}

// ============================================
// VOICE RECORDING
// ============================================
function startRecording() {
    if (!state.mediaRecorder) {
        showNotification('Microphone non disponible', 'error');
        return;
    }
    
    if (!state.currentGroup) {
        showNotification('Rejoignez un groupe d\'abord', 'error');
        return;
    }
    
    state.audioChunks = [];
    state.recordingStartTime = Date.now();
    state.isRecording = true;
    
    state.mediaRecorder.start();
    
    // Afficher le panel d'enregistrement
    elements.messageForm.style.display = 'none';
    elements.recordingPanel.style.display = 'block';
    
    // Démarrer le timer
    updateRecordingTimer();
}

function updateRecordingTimer() {
    if (!state.isRecording) return;
    
    const elapsed = Math.floor((Date.now() - state.recordingStartTime) / 1000);
    const minutes = Math.floor(elapsed / 60);
    const seconds = elapsed % 60;
    
    elements.recordingTimer.textContent = 
        `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    
    // Arrêter automatiquement après 2 minutes
    if (elapsed >= 120) {
        stopRecording();
        return;
    }
    
    setTimeout(updateRecordingTimer, 1000);
}

function stopRecording() {
    if (!state.isRecording) return;
    
    state.isRecording = false;
    state.mediaRecorder.stop();
}

function cancelRecording() {
    if (!state.isRecording) return;
    
    state.isRecording = false;
    state.audioChunks = [];
    
    if (state.mediaRecorder.state === 'recording') {
        state.mediaRecorder.stop();
    }
    
    // Réafficher le formulaire
    elements.recordingPanel.style.display = 'none';
    elements.messageForm.style.display = 'flex';
}

function handleRecordingStop() {
    const duration = Math.floor((Date.now() - state.recordingStartTime) / 1000);
    
    if (state.audioChunks.length === 0 || duration < 1) {
        showNotification('Enregistrement trop court', 'error');
        cancelRecording();
        return;
    }
    
    const audioBlob = new Blob(state.audioChunks, { type: 'audio/webm;codecs=opus' });
    state.audioChunks = [];
    
    // Convertir en base64
    const reader = new FileReader();
    reader.readAsDataURL(audioBlob);
    reader.onloadend = () => {
        socket.emit('voice-message', {
            username: state.username,
            base64: reader.result,
            group: state.currentGroup,
            duration
        });
        
        // Réafficher le formulaire
        elements.recordingPanel.style.display = 'none';
        elements.messageForm.style.display = 'flex';
        
        showNotification('Message vocal envoyé', 'success');
    };
}

// ============================================
// MESSAGE RENDERING
// ============================================
function addMessage(messageData) {
    const { id, username, message, time, type, reactions } = messageData;
    const isSent = username === state.username;
    
    const li = document.createElement('li');
    li.className = `message ${isSent ? 'sent' : 'received'}`;
    li.dataset.messageId = id;
    li.dataset.username = username;
    
    if (type === 'voice') {
        li.innerHTML = createVoiceMessageHTML(messageData, isSent);
    } else {
        li.innerHTML = createTextMessageHTML(messageData, isSent);
    }
    
    // Attacher le context menu
    li.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        showContextMenu(e, messageData);
    });
    
    li.addEventListener('touchstart', handleTouchStart);
    li.addEventListener('touchend', handleTouchEnd);
    
    elements.messagesList.appendChild(li);
    scrollToBottom();
    
    // Jouer le son si activé
    if (!isSent && state.soundEnabled) {
        playNotificationSound();
    }
    
    // Notification desktop
    if (!isSent && state.notificationsEnabled && document.hidden) {
        showDesktopNotification(username, message || 'Message vocal');
    }
}

function createTextMessageHTML(data, isSent) {
    const { username, message, time, reactions, id } = data;
    
    return `
        <div class="message-bubble">
            ${!isSent ? `<div class="message-header">
                <span class="message-username">${escapeHTML(username)}</span>
                <span class="message-time">${time}</span>
            </div>` : ''}
            <div class="message-content">${escapeHTML(message)}</div>
            ${isSent ? `<div class="message-time" style="text-align: right; margin-top: 4px; font-size: 11px; color: var(--text-tertiary);">${time}</div>` : ''}
            ${renderReactions(reactions)}
            ${isSent ? `<div class="message-actions">
                <button onclick="deleteMessage('${id}')" title="Supprimer">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                    </svg>
                </button>
            </div>` : ''}
        </div>
    `;
}

function createVoiceMessageHTML(data, isSent) {
    const { id, username, base64, duration, time, reactions } = data;
    
    return `
        <div class="message-bubble">
            ${!isSent ? `<div class="message-header">
                <span class="message-username">${escapeHTML(username)}</span>
                <span class="message-time">${time}</span>
            </div>` : ''}
            <div class="voice-message">
                <button class="voice-play-btn" onclick="playVoiceMessage('${id}', '${base64}')">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8 5v14l11-7z"/>
                    </svg>
                </button>
                <div class="voice-waveform" id="waveform-${id}">
                    ${Array(8).fill().map(() => '<span></span>').join('')}
                </div>
                <span class="voice-duration">${formatDuration(duration)}</span>
            </div>
            ${isSent ? `<div class="message-time" style="text-align: right; margin-top: 4px; font-size: 11px; color: var(--text-tertiary);">${time}</div>` : ''}
            ${renderReactions(reactions)}
            ${isSent ? `<div class="message-actions">
                <button onclick="deleteMessage('${id}')" title="Supprimer">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                    </svg>
                </button>
            </div>` : ''}
        </div>
    `;
}

function renderReactions(reactions) {
    if (!reactions || Object.keys(reactions).length === 0) return '';
    
    return `
        <div class="message-reactions">
            ${Object.entries(reactions).map(([emoji, users]) => `
                <span class="reaction">
                    <span class="reaction-emoji">${emoji}</span>
                    <span class="reaction-count">${users.length}</span>
                </span>
            `).join('')}
        </div>
    `;
}

function playVoiceMessage(messageId, base64) {
    const audio = new Audio(base64);
    const waveform = document.getElementById(`waveform-${messageId}`);
    const btn = event.target.closest('.voice-play-btn');
    
    if (waveform) waveform.classList.add('playing');
    
    btn.innerHTML = `
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
            <path d="M6 4h4v16H6zM14 4h4v16h-4z"/>
        </svg>
    `;
    
    audio.play();
    
    audio.onended = () => {
        if (waveform) waveform.classList.remove('playing');
        btn.innerHTML = `
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z"/>
            </svg>
        `;
    };
}

// ============================================
// MESSAGE ACTIONS
// ============================================
let touchTimer = null;

function handleTouchStart(e) {
    const message = e.currentTarget;
    touchTimer = setTimeout(() => {
        const messageData = {
            id: message.dataset.messageId,
            username: message.dataset.username
        };
        showContextMenu(e.touches[0], messageData);
    }, 500);
}

function handleTouchEnd() {
    clearTimeout(touchTimer);
}

function showContextMenu(e, messageData) {
    const menu = elements.contextMenu;
    state.contextMenuTarget = messageData;
    
    // Positionner le menu
    menu.style.display = 'block';
    menu.style.left = e.clientX + 'px';
    menu.style.top = e.clientY + 'px';
    
    // Masquer le bouton supprimer si ce n'est pas notre message
    const deleteBtn = menu.querySelector('[data-action="delete"]');
    if (messageData.username !== state.username) {
        deleteBtn.style.display = 'none';
    } else {
        deleteBtn.style.display = 'flex';
    }
}

function handleContextMenuAction(e) {
    const action = e.currentTarget.dataset.action;
    const messageData = state.contextMenuTarget;
    
    if (!messageData) return;
    
    switch (action) {
        case 'react':
            elements.toolbar.style.display = 'flex';
            // Attacher l'action de réaction temporairement
            document.querySelectorAll('.emoji-btn').forEach(btn => {
                btn.onclick = () => {
                    addReaction(messageData.id, btn.dataset.emoji);
                    elements.toolbar.style.display = 'none';
                };
            });
            break;
            
        case 'copy':
            copyMessage(messageData.id);
            break;
            
        case 'delete':
            if (confirm('Supprimer ce message ?')) {
                deleteMessage(messageData.id);
            }
            break;
    }
    
    elements.contextMenu.style.display = 'none';
}

function deleteMessage(messageId) {
    socket.emit('delete-message', {
        messageId,
        group: state.currentGroup,
        username: state.username
    });
}

function addReaction(messageId, emoji) {
    socket.emit('add-reaction', {
        messageId,
        group: state.currentGroup,
        emoji,
        username: state.username
    });
}

function copyMessage(messageId) {
    const message = document.querySelector(`[data-message-id="${messageId}"]`);
    if (!message) return;
    
    const text = message.querySelector('.message-content')?.textContent;
    if (!text) return;
    
    navigator.clipboard.writeText(text).then(() => {
        showNotification('Message copié', 'success');
    });
}

// ============================================
// SOCKET EVENTS
// ============================================
socket.on('load-history', (messages) => {
    elements.messagesList.innerHTML = '';
    messages.forEach(msg => addMessage(msg));
});

socket.on('chat-message', (data) => {
    addMessage(data);
});

socket.on('voice-message', (data) => {
    addMessage(data);
    
    // Lecture automatique si activée et pas notre message
    if (state.autoPlayVoice && data.username !== state.username) {
        setTimeout(() => {
            const audio = new Audio(data.base64);
            audio.play().catch(err => {
                console.log('Autoplay bloqué:', err);
            });
        }, 500);
    }
});

socket.on('message-deleted', ({ messageId }) => {
    const message = document.querySelector(`[data-message-id="${messageId}"]`);
    if (message) {
        message.style.animation = 'fadeOut 0.3s ease';
        setTimeout(() => message.remove(), 300);
    }
});

socket.on('reaction-added', ({ messageId, reactions }) => {
    const message = document.querySelector(`[data-message-id="${messageId}"]`);
    if (!message) return;
    
    const existingReactions = message.querySelector('.message-reactions');
    if (existingReactions) {
        existingReactions.innerHTML = renderReactions(reactions).replace(/<\/?div[^>]*>/g, '');
    } else {
        const bubble = message.querySelector('.message-bubble');
        const reactionsHTML = renderReactions(reactions);
        bubble.insertAdjacentHTML('beforeend', reactionsHTML);
    }
});

socket.on('user-joined', ({ username, userCount }) => {
    elements.onlineCount.textContent = `${userCount} en ligne`;
    showNotification(`${username} a rejoint le groupe`, 'info');
});

socket.on('user-left', ({ username, userCount }) => {
    elements.onlineCount.textContent = `${userCount} en ligne`;
    showNotification(`${username} a quitté le groupe`, 'info');
});

socket.on('online-users', (users) => {
    renderOnlineUsers(users);
});

socket.on('user-typing', ({ username, isTyping }) => {
    if (isTyping) {
        elements.typingIndicator.style.display = 'flex';
    } else {
        elements.typingIndicator.style.display = 'none';
    }
});

// ============================================
// UTILITIES
// ============================================
function renderOnlineUsers(users) {
    if (users.length === 0) {
        elements.onlineUsersList.innerHTML = '<li style="text-align: center; color: var(--text-tertiary); padding: var(--spacing-lg);">Aucun utilisateur</li>';
        return;
    }
    
    elements.onlineUsersList.innerHTML = users.map(user => `
        <li>
            <div class="user-avatar" style="position: relative;">
                ${user.charAt(0).toUpperCase()}
                <div class="user-status"></div>
            </div>
            <span>${escapeHTML(user)}</span>
        </li>
    `).join('');
}

function scrollToBottom() {
    elements.messagesContainer.scrollTop = elements.messagesContainer.scrollHeight;
}

function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function formatDuration(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
}

function playNotificationSound() {
    // Créer un son de notification simple
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    
    oscillator.frequency.value = 800;
    oscillator.type = 'sine';
    gainNode.gain.value = 0.1;
    
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.1);
}

function showDesktopNotification(username, message) {
    if (!state.notificationsEnabled || Notification.permission !== 'granted') return;
    
    new Notification(`${username} - ${state.currentGroup}`, {
        body: message,
        icon: '/icon.png',
        badge: '/badge.png',
        tag: 'chat-message',
        requireInteraction: false
    });
}

function showNotification(message, type = 'info') {
    // Créer une notification toast simple
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    toast.style.cssText = `
        position: fixed;
        bottom: calc(var(--safe-bottom) + 100px);
        left: 50%;
        transform: translateX(-50%);
        background: ${type === 'error' ? '#EF4444' : type === 'success' ? '#10B981' : 'var(--primary-light)'};
        color: white;
        padding: 12px 24px;
        border-radius: 8px;
        font-size: 14px;
        font-weight: 500;
        z-index: 9999;
        box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        animation: slideInUp 0.3s ease;
    `;
    
    document.body.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = 'fadeOut 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function loadSettings() {
    state.autoPlayVoice = localStorage.getItem('autoPlayVoice') === 'true';
    state.notificationsEnabled = localStorage.getItem('notificationsEnabled') === 'true';
    state.soundEnabled = localStorage.getItem('soundEnabled') !== 'false'; // Par défaut true
    
    elements.autoPlayToggle.checked = state.autoPlayVoice;
    elements.notificationsToggle.checked = state.notificationsEnabled;
    elements.soundToggle.checked = state.soundEnabled;
    
    // Charger le nom d'utilisateur si sauvegardé
    const savedUsername = localStorage.getItem('username');
    if (savedUsername) {
        elements.usernameModal.value = savedUsername;
    }
}

function saveSettings() {
    localStorage.setItem('autoPlayVoice', state.autoPlayVoice);
    localStorage.setItem('notificationsEnabled', state.notificationsEnabled);
    localStorage.setItem('soundEnabled', state.soundEnabled);
}

// Animation CSS pour fadeOut
const style = document.createElement('style');
style.textContent = `
    @keyframes fadeOut {
        from { opacity: 1; transform: scale(1); }
        to { opacity: 0; transform: scale(0.8); }
    }
`;
document.head.appendChild(style);

// ============================================
// START APPLICATION
// ============================================
document.addEventListener('DOMContentLoaded', init);

// Empêcher le zoom sur iOS
document.addEventListener('gesturestart', (e) => {
    e.preventDefault();
});

// Prévenir le comportement par défaut du swipe back sur iOS
let touchStartX = 0;
document.addEventListener('touchstart', (e) => {
    touchStartX = e.touches[0].clientX;
}, { passive: true });

document.addEventListener('touchmove', (e) => {
    if (touchStartX < 10 && e.touches[0].clientX > touchStartX) {
        // Swipe from left edge - let browser handle it
        return;
    }
}, { passive: true });

// Gestion du clavier mobile
let initialHeight = window.innerHeight;
window.addEventListener('resize', () => {
    // Ajuster la hauteur quand le clavier apparaît
    if (window.innerHeight < initialHeight) {
        elements.messagesContainer.style.height = `calc(100vh - ${initialHeight - window.innerHeight}px - 180px)`;
    } else {
        elements.messagesContainer.style.height = '';
    }
});

console.log('✅ ChatApp initialisée');