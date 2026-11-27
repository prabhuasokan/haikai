// POST /api/compose -> { lines: [[{cube, face}, ...] x 3] }
import { composeHaiku } from "../server/haiku.js";
import { getClient, post } from "../server/http.js";

export const config = { maxDuration: 30 };

// POST body may name a mood: "sensual", "romantic" or "tender"; anything else is ignored.
export default post(async (body) => composeHaiku(getClient(), { mood: body.mood }));
