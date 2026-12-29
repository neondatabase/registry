import { Authenticated, CurrentUser } from "@neon/auth/effect";
import { toFunction } from "@neon/functions/effect";
import { Effect, Layer, Schema } from "effect";
import {
  HttpApi,
  HttpApiBuilder,
  HttpApiEndpoint,
  HttpApiGroup,
} from "effect/http-api";

import { tokenAuth } from "@/server/auth";
import { cors } from "@/server/cors";

// The browser calls this with the `client` of web/lib/session.ts, which sends
// the token of the user: `client.fetch(functionUrl("<slug in neon.ts>"))`.
const greeting = HttpApi.make("greeting")
  .add(
    HttpApiGroup.make("greeting").add(
      HttpApiEndpoint.get("read", "/", { success: Schema.String }),
    ),
  )
  .middleware(Authenticated);

const handlers = HttpApiBuilder.group(greeting, "greeting", (handlers) =>
  handlers.handle("read", () =>
    Effect.map(CurrentUser, (user) => `Hello, ${user.name}`),
  ),
);

export default toFunction(greeting, Layer.merge(handlers, cors), tokenAuth);
