-- Contracts Finder's 90-day reread stopped at a short page on 13 November 2026 and
-- was marked finished, so awards before that show no winner, price or end date.
-- Read the rest: start at the place it stopped, and go back to the same first day.
update public.sources
set reread_from   = '2026-09-25T01:00:00Z',
    reread_to     = now(),
    reread_cursor = 'https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search'
                    || '?publishedFrom=2026-09-25T01%3A00%3A00.000Z'
                    || '&publishedTo=2026-11-14T00%3A00%3A00.000Z&limit=100'
where name = 'contracts-finder'
  and reread_from is null;
