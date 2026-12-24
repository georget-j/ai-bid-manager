import type { GrantListName } from "./types";

/** Who gave the money, as said on the page and in the letter. */
export const FUNDERS: Record<GrantListName, { name: string; url: string }> = {
  "heritage-fund": {
    name: "The National Lottery Heritage Fund",
    url: "https://www.heritagefund.org.uk/about/insight/open-data",
  },
  "school-condition": {
    name: "the Department for Education",
    url: "https://www.gov.uk/guidance/condition-improvement-fund",
  },
};
