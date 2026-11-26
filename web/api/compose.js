// POST /api/compose -> { lines: [[{cube, face}, ...] x 3] }
import { composeHaiku } from "../server/haiku.js";
import { getClient, post } from "../server/http.js";

export const config = { maxDuration: 30 };

export default post(async () => ({ lines: await composeHaiku(getClient()) }));
