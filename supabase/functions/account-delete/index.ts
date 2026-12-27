// Self-service account deletion: removes every stored object for the caller,
// then deletes the auth user (all rows cascade). Requires the caller's JWT.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

const BUCKETS = ["tracks", "evidence", "raw-video"];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "not signed in" }, 401);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let removed = 0;
  // Every file first, and the account only once none is left: with the account gone, nobody could
  // ask for a file that stayed behind. A list gives 1000 at most, so it is read until it is empty.
  try {
    for (const bucket of BUCKETS) {
      const files = admin.storage.from(bucket);
      const inside = async (path: string) => {
        const { data, error } = await files.list(path, { limit: 1000 });
        if (error) throw error;
        return data;
      };
      // Objects are stored as <uid>/<analysis id>/<file>.
      for (let folders = await inside(user.id); folders.length; folders = await inside(user.id)) {
        const before = removed;
        for (const folder of folders) {
          const prefix = `${user.id}/${folder.name}`;
          const paths = folder.id ? [prefix] : (await inside(prefix)).map((f) => `${prefix}/${f.name}`);
          if (!paths.length) continue;
          const { data, error } = await files.remove(paths);
          if (error) throw error;
          removed += data.length;
        }
        if (removed === before) throw new Error("files could not be removed");
      }
    }
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "files could not be removed" }, 500);
  }
  await admin.from("audit_log").insert({ actor_id: null, subject_owner: null, action: "account_deleted", subject_type: "user", subject_id: user.id, detail: { objects_removed: removed } });
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return json({ error: error.message }, 500);
  return json({ deleted: true, objectsRemoved: removed });
});
