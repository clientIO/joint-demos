import { createDiagram } from './diagram.js';
import { collaborate } from './collaboration.js';
import './styles.css';

// The public key of your Liveblocks project (see `.env.example`).
const PUBLIC_API_KEY = import.meta.env.VITE_LIVEBLOCKS_PUBLIC_KEY;

// Who you are and which room you join come from the URL:
// `?room=my-room&name=Alice&color=6366f1`. Without a room, a new one is
// created and written to the URL, so the link can be shared.
const params = new URLSearchParams(window.location.search);
if (!params.has('room')) {
    params.set('room', 'jointjs-demo-' + Math.random().toString(36).slice(2));
    window.history.replaceState(null, '', '?' + params);
}
const roomId = params.get('room');
const name = params.get('name') || 'Guest';
const color = '#' + (params.get('color') || '0ea5e9');

const el = document.querySelector('.collaborator');
el.querySelector('.name').textContent = name;

if (PUBLIC_API_KEY) {
    const paper = createDiagram(el.querySelector('.paper'));
    await collaborate(paper, { publicApiKey: PUBLIC_API_KEY, roomId, name, color });
    // Embedded in a page, tell it that the room is ready. The JointJS docs
    // load the second collaborator only then: two clients joining a new
    // room at the same moment would both create its storage.
    if (window.parent !== window) {
        window.parent.postMessage({ type: 'liveblocks:storage-loaded', room: roomId }, '*');
    }
} else {
    const message = document.createElement('div');
    message.className = 'message';
    message.textContent = 'Set VITE_LIVEBLOCKS_PUBLIC_KEY in .env.local to the public key of your Liveblocks project.';
    el.appendChild(message);
}
