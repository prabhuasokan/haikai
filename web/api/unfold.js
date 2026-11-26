// POST /api/unfold { lines: ["...", "...", "..."] } -> { meaning, spark, paragraph }
import { unfoldHaiku, validatePoem } from "../server/haiku.js";
import { getClient, post } from "../server/http.js";

export const config = { maxDuration: 30 };

export default post(async (body) => {
  // Check the poem before touching the model, so bad input never costs a call.
  const poem = validatePoem(body.lines);
  return unfoldHaiku(getClient(), poem);
});
