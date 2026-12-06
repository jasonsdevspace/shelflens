import './styles.css';

import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { startAnalytics } from './analytics.js';
import { App } from './App.jsx';
import { SwitchesRoom, WaitingRoom } from './app/WaitingRoom.jsx';
import { controlledByWorker } from './worker/register.js';

startAnalytics();

const base = import.meta.env.BASE_URL;
const root = document.getElementById('root');
if (!root) throw new Error('the page has no root element');

const render = (ready: Promise<void>) => {
    createRoot(root).render(
        <StrictMode>
            <StatusProvider>
                <App
                    apiUrl={`${base}graphql`}
                    eventsUrl={`${base}events`}
                    rulesUrl={`${base}rules`}
                    ready={ready}
                    room={<WaitingRoom />}
                    toolsRoom={<SwitchesRoom />}
                />
            </StatusProvider>
        </StrictMode>
    );
};

// In development the dev server answers the API. In production the worker does.
render(import.meta.env.DEV ? Promise.resolve() : controlledByWorker(`${base}sw.js`, base));
