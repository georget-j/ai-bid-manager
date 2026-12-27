-- The Education Authority's roofing list has two pages on eTendersNI. Ours was the
-- one for firms already on the list. New firms apply on the other. Safe to run twice.
update manual_sources set
  url = 'https://etendersni.gov.uk/epps/cft/prepareViewCfTWS.do?resourceId=4748837',
  how = 'Register on eTendersNI, open DSS11-ROOFING New Applications (EANI-3757), then fill in its application form and send it through Messaging.',
  needs = 'Three client references, each with a letter or email from the client, and questions on health and safety and your technical ability. You apply for the size of job you want: up to £30,000, £500,000 or £2 million.',
  checked_on = '2026-12-27'
where name = 'Education Authority roofing works'
  and url like '%resourceId=4874209%';
