import { Hono } from 'hono';
import { voyagerProfileSchema } from '../../application/validators/voyagerValidator';
import { VoyagerController } from '../controllers/VoyagerController';
import { requestValidator } from '../middlewares/requestValidator';

const voyagerRoutes = new Hono();

voyagerRoutes.post('/profile', requestValidator(voyagerProfileSchema), VoyagerController.fetchProfile);

export default voyagerRoutes;