import { mount } from 'svelte';
import './ui/tokens.css';
import './ui/ui.css';
import App from './ui/App.svelte';

mount(App, { target: document.getElementById('app')! });
