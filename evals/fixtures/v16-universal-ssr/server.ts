import 'zone.js/node';
import { ngExpressEngine } from '@nguniversal/express-engine';
import * as express from 'express';
import { AppServerModule } from './src/main.server';
export function app() { const server = express(); server.engine('html', ngExpressEngine({ bootstrap: AppServerModule })); return server; }
