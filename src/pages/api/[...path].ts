import type { NextApiRequest, NextApiResponse } from 'next';
import backend from '../../../server';

export const config = {
  api: { bodyParser: false, externalResolver: true, responseLimit: '20mb' },
};

// Keep the tested export, mail, and legacy-share contracts in one backend.
export default function handler(request: NextApiRequest, response: NextApiResponse) {
  backend(request, response);
}
