import { mount } from 'svelte';
import './ui/tokens.css';
import './ui/ui.css';
import App from './ui/App.svelte';
import { updater } from './ui/update.svelte';

updater.start();
mount(App, { target: document.getElementById('app')! });
