// The two demo study sites. site/data/sites.json is the local copy with localhost addresses.
import local from "../site/data/sites.json" with { type: "json" };
export const SITES = local.sites;
