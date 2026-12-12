import { httpRouter } from "convex/server";
import { interactions } from "./discord";

const http = httpRouter();

http.route({
  path: "/discord/interactions",
  method: "POST",
  handler: interactions,
});

export default http;
