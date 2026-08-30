import { Hono } from 'hono';
import { sduiFetchSchema, sduiProfileSchema } from '../../application/validators/sduiValidator';
import { SduiController } from '../controllers/SduiController';
import { requestValidator } from '../middlewares/requestValidator';

const sduiRoutes = new Hono();

sduiRoutes.get('/sections', SduiController.listSections);
sduiRoutes.post('/screen', requestValidator(sduiFetchSchema), SduiController.fetchScreen);
sduiRoutes.post('/screen/raw', requestValidator(sduiFetchSchema), SduiController.fetchRaw);
sduiRoutes.post('/profile', requestValidator(sduiProfileSchema), SduiController.fetchProfile);

export default sduiRoutes;
