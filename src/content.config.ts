import { defineCollection } from "astro/content/config";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { BLOG_DATE_PATTERN } from "./utils/date";

// see https://docs.astro.build/en/guides/content-collections/
const projectsCollection = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/projects" }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    tags: z.array(z.string()),
    titleImages: z.array(z.string()),
  }),
});

const blogCollection = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/blog" }),
  schema: z.object({
    title: z.string(),
    // Meta description for search results (ideally 110-160 characters). Without it an excerpt of the post body is used.
    description: z.string().optional(),
    timetoreadmins: z.number(),
    date: z.string().regex(BLOG_DATE_PATTERN, "date must be in the format DD.MM.YYYY"),
    tags: z.array(z.string()),
    image: z.string(),
  }),
});

// Below keys should match collections directory name in "src/content"
export const collections = {
  projects: projectsCollection,
  blog: blogCollection,
};
