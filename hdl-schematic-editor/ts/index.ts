import 'core-js/stable';
import 'regenerator-runtime/runtime';
import './styles/theme.css';
import './styles/main.scss';
import { setTheme } from '@joint/plus';
import { App } from './src/app';
import { appConfig } from './src/configs';
import { loadExample } from './src/actions/diagram-actions';

setTheme('minimal');

const app = new App(document.getElementById('app') as HTMLDivElement);
loadExample(app, appConfig.examples[0].file);
