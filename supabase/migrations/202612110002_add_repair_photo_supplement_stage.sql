set local lock_timeout = '2s';
alter table files add column if not exists repair_photo_supplement_stage text;
