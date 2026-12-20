-- Enable Row Level Security with no policies so public Supabase API cannot read/write directly
alter table public.users         enable row level security;
alter table public.listings      enable row level security;
alter table public.reservations  enable row level security;
alter table public.notifications enable row level security;
