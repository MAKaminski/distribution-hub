// The site's only data source. A production build on fixture data is refused, so
// invented repos can never be published as real ones.
import site from "../data/site.json";
import palette from "../data/palette.json";

if ((site.source === "fixture" || site.hero.fixture) && process.env.VERCEL_ENV === "production") {
  throw new Error("Refusing a production build on fixture data. Run `dist site build` against GitHub, put real numbers in content/hero.yaml (fixture: false), and commit src/data/site.json.");
}

export const POSITIONING_LEAD = "Product and engineering leader";
export { site, palette };
