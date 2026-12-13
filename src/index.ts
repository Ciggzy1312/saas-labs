import { httpServerHandler } from 'cloudflare:node';
import express from 'express';
import routes from './routes';

const app = express();
app.use(routes);

app.listen(3000);
export default httpServerHandler({ port: 3000 });
