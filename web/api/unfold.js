// POST /api/unfold { lines: ["...", "...", "..."] } -> { meaning, spark, paragraph }
import { unfoldHaiku, validatePoem } from "../server/haiku.js";
import { getClient, post } from "../server/http.js";

export const config = { maxDuration: 30 };

export default post(async (body) => unfoldHaiku(getClient(), validatePoem(body.lines)));
