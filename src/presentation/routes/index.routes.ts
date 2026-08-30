import { Hono } from 'hono';
import sduiRoutes from './sdui.routes';
import voyagerRoutes from './voyager.routes';

const routes = new Hono();

routes.route('/v1/sdui', sduiRoutes);
routes.route('/v1/voyager', voyagerRoutes);

export default routes;
