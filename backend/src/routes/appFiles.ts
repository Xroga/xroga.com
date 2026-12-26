/** Download of a file a connected app gave back in this person's answer. The address is random, short-lived and for one file. */
import { Router } from 'express';
import { receivedFile } from '../services/integrations/appFiles.js';
import { fileResponseHeaders } from '../services/storage/fileDeliveryPolicy.js';

const router = Router();

router.get('/:id', (req, res) => {
  const file = receivedFile(String(req.params.id));
  if (!file) return res.status(404).type('text/plain').send('This file is no longer here. Ask Xroga for it again.');
  return res.status(200).set({ ...fileResponseHeaders(file.name, file.mimeType), 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' }).send(file.bytes);
});

export default router;
