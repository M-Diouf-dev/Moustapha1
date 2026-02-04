const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);

app.use(express.static(__dirname + '/public'));

// Stockage en mémoire des messages et utilisateurs
const groupMessages = new Map(); // groupName -> array of messages
const groupUsers = new Map(); // groupName -> Set of users
const userSettings = new Map(); // socketId -> {autoPlayVoice, username}

io.on('connection', socket => {
    console.log('✅ Un utilisateur est connecté:', socket.id);

    // Rejoindre un groupe
    socket.on('join-group', ({ groupName, username }) => {
        if(!groupName || !username) return;
        
        // Quitter les anciens groupes
        Array.from(socket.rooms).forEach(room => {
            if(room !== socket.id) {
                socket.leave(room);
                if(groupUsers.has(room)) {
                    groupUsers.get(room).delete(socket.id);
                    io.to(room).emit('user-left', { username, userCount: groupUsers.get(room).size });
                }
            }
        });

        socket.join(groupName);
        
        // Initialiser le groupe si nécessaire
        if(!groupMessages.has(groupName)) {
            groupMessages.set(groupName, []);
        }
        if(!groupUsers.has(groupName)) {
            groupUsers.set(groupName, new Set());
        }
        
        groupUsers.get(groupName).add(socket.id);
        userSettings.set(socket.id, { autoPlayVoice: false, username });
        
        console.log(`👤 ${username} a rejoint le groupe ${groupName}`);
        
        // Envoyer l'historique des messages
        const history = groupMessages.get(groupName);
        socket.emit('load-history', history);
        
        // Notifier les autres membres
        io.to(groupName).emit('user-joined', { 
            username, 
            userCount: groupUsers.get(groupName).size 
        });
        
        // Envoyer la liste des utilisateurs en ligne
        const onlineUsers = Array.from(groupUsers.get(groupName))
            .map(id => userSettings.get(id)?.username)
            .filter(Boolean);
        io.to(groupName).emit('online-users', onlineUsers);
    });

    // Message texte
    socket.on('chat-message', ({ username, message, group }) => {
        if(!username || !message || !group) return;
        
        const messageData = {
            id: Date.now() + Math.random(),
            username,
            message,
            time: new Date().toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' }),
            timestamp: Date.now(),
            type: 'text',
            reactions: {}
        };
        
        // Stocker le message
        if(groupMessages.has(group)) {
            groupMessages.get(group).push(messageData);
            // Limiter à 100 derniers messages
            if(groupMessages.get(group).length > 100) {
                groupMessages.get(group).shift();
            }
        }
        
        io.to(group).emit('chat-message', messageData);
    });

    // Message vocal
    socket.on('voice-message', ({ username, base64, group, duration }) => {
        if(!base64 || !group || !username) return;
        
        const messageData = {
            id: Date.now() + Math.random(),
            username,
            base64,
            duration,
            time: new Date().toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' }),
            timestamp: Date.now(),
            type: 'voice',
            reactions: {}
        };
        
        // Stocker le message vocal
        if(groupMessages.has(group)) {
            groupMessages.get(group).push(messageData);
            if(groupMessages.get(group).length > 100) {
                groupMessages.get(group).shift();
            }
        }
        
        io.to(group).emit('voice-message', messageData);
    });

    // Suppression de message
    socket.on('delete-message', ({ messageId, group, username }) => {
        if(!messageId || !group || !username) return;
        
        if(groupMessages.has(group)) {
            const messages = groupMessages.get(group);
            const messageIndex = messages.findIndex(m => m.id === messageId);
            
            if(messageIndex !== -1) {
                const message = messages[messageIndex];
                // Vérifier que c'est bien l'auteur du message
                if(message.username === username) {
                    messages.splice(messageIndex, 1);
                    io.to(group).emit('message-deleted', { messageId });
                }
            }
        }
    });

    // Réaction à un message
    socket.on('add-reaction', ({ messageId, group, emoji, username }) => {
        if(!messageId || !group || !emoji || !username) return;
        
        if(groupMessages.has(group)) {
            const messages = groupMessages.get(group);
            const message = messages.find(m => m.id === messageId);
            
            if(message) {
                if(!message.reactions[emoji]) {
                    message.reactions[emoji] = [];
                }
                if(!message.reactions[emoji].includes(username)) {
                    message.reactions[emoji].push(username);
                }
                io.to(group).emit('reaction-added', { messageId, emoji, username, reactions: message.reactions });
            }
        }
    });

    // Paramètres utilisateur
    socket.on('update-settings', ({ autoPlayVoice }) => {
        const settings = userSettings.get(socket.id);
        if(settings) {
            settings.autoPlayVoice = autoPlayVoice;
            socket.emit('settings-updated', { autoPlayVoice });
        }
    });

    // Indicateur de frappe
    socket.on('typing', ({ group, username, isTyping }) => {
        socket.to(group).emit('user-typing', { username, isTyping });
    });

    // Déconnexion
    socket.on('disconnect', () => {
        const settings = userSettings.get(socket.id);
        const username = settings?.username;
        
        // Retirer l'utilisateur de tous les groupes
        groupUsers.forEach((users, groupName) => {
            if(users.has(socket.id)) {
                users.delete(socket.id);
                io.to(groupName).emit('user-left', { 
                    username, 
                    userCount: users.size 
                });
                
                // Mettre à jour la liste des utilisateurs en ligne
                const onlineUsers = Array.from(users)
                    .map(id => userSettings.get(id)?.username)
                    .filter(Boolean);
                io.to(groupName).emit('online-users', onlineUsers);
            }
        });
        
        userSettings.delete(socket.id);
        console.log('❌ Un utilisateur s\'est déconnecté:', socket.id);
    });
});

const PORT = process.env.PORT || 4567;
http.listen(PORT, () => {
    console.log(`🚀 Serveur démarré sur http://localhost:${PORT}`);
});