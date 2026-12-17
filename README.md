# Battle of the Typists (BoTTs)

Live typing tournament: heats, knockouts, a three-round Grand Final and a champion show.

## Admin
Open the site address followed by `#admin`.
Admin name `Red_Claw`, password `Redcorerules` (built in as defaults).
To change them, set `ADMIN_USER` and `ADMIN_PASSWORD` in Render. If you already set `ADMIN_PASSWORD` there, update it to `Redcorerules` or delete it, otherwise the Render value wins. Five wrong admin passwords from one address lock admin login from that address for 5 minutes.

## Deploy (free)
1. **Neon**: create a free project (any region), copy the connection string.
2. Push this folder to GitHub.
3. **Render**: New Web Service, connect the repo, region Frankfurt, plan Free. Build `npm install`, start `npm start`, health check path `/health`.
4. Environment variables: `DATABASE_URL` (Neon string), `SECRET` (long random text; never change it, it encrypts player passwords). Optional: `ADMIN_USER`, `ADMIN_PASSWORD`.
5. Open the site, go to `/#admin`, and follow the Control tab guide.

The free Render service sleeps when idle; open the site a minute before the first match. All state is saved to Neon.

## Running a tournament
Players tab: add players (min 4) > Control tab: Plan the tournament (automatic or manual times) > Schedule tab: screenshot the match cards, then for each match Call players, wait for Ready, Start race > End preliminary > knockouts > Grand Final.
Adding a late player means cancelling the plan (erases heats and results, keeps players), registering them and planning again.

## New tournament
Once there is a champion (or the plan is cancelled), press **+ Add new tournament** in the Control tab, tick the returning players and create it. They keep their usernames and passwords. The previous champion is shown as **Reigning champion** until a new one is crowned. Heats, results, bracket, picks, replays and chat from the old tournament are erased. More previous players can be added in the Players tab.

## Editing players
In the Players tab: **Rename** changes a username (same password), **Disqualify** removes them from the tournament but keeps them listed, **Delete** removes their login.

## Self-registration
In the admin Players tab press **Open registration**. The login page then shows a Register card where people choose their own username and password and are logged in straight away. You get a popup and a log entry for each one, and they appear in the Logins list. Press **Close registration** to stop it. Planning the tournament closes it automatically.

## Predictions
Once a knockout match has its players, anyone logged in (players and guests) can tap who they think will win in the Schedule tab. Picks close the moment the players are called. Players cannot pick in their own match. After picks close, everyone sees the split. Points: Round of 16 = 1, Quarterfinals = 2, Semifinals and Battle for Third = 3, Grand Final = 4. The Picks tab shows the Best predictors board. Cancelling the plan erases all picks. Guests are identified by the display name they type, so the same name on a new device continues the same picks.

## Typing screen
The race screen never scrolls the page by itself. The text sits in a fixed window (2 to 6 lines) and glides under a steady cursor, so people can scroll or tap anywhere while racing and nothing fights them. The cursor and text are animated every frame, so typing stays smooth even with 8 racers. Progress is shown as a slider per racer.

Everyone can open the sliders icon in the top bar to change their own look (cursor style, glide, font, text size, spacing, lines shown, text width, colours, slider or cars). It is saved on that device. Logged in as admin, the same sheet shows live phone and laptop previews side by side. "Make this the default for everyone" applies your look to everybody who has not changed their own; "Remove the default" goes back to the built-in look. `typing-look-studio.html` is the same studio as a standalone file for trying looks without the server.

## Launch checklist
- [ ] Render has `DATABASE_URL` and `SECRET` set, and the startup log shows no WARNING lines.
- [ ] Open `/health` and see `ok`.
- [ ] Open the site a few minutes before the first match so the free service is awake.
- [ ] Register every player, then write down or screenshot the Players tab (each player's security key).
- [ ] Plan the tournament only after all players are registered.
