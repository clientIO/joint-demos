import { createRoot } from 'react-dom/client';
import { Collaboration } from './collaboration';
import { Diagram } from './diagram';
import '@joint/react/styles.css';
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
const roomId = params.get('room')!;
const name = params.get('name') || 'Guest';
const color = '#' + (params.get('color') || '0ea5e9');

createRoot(document.getElementById('root')!).render(
    <div className="collaborator">
        <div className="name">{name}</div>
        {PUBLIC_API_KEY ? (
            <Collaboration publicApiKey={PUBLIC_API_KEY} roomId={roomId} name={name} color={color}>
                <Diagram name={name} />
            </Collaboration>
        ) : (
            <div className="message">
                Set VITE_LIVEBLOCKS_PUBLIC_KEY in .env.local to the public key of your Liveblocks project.
            </div>
        )}
    </div>
);
