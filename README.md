# Gridbound prototype

A framework-free browser prototype for building and running a robot movement program.

## Run locally

The page loads `world.json` with `fetch`, so serve this folder over HTTP instead of opening `index.html` directly. For example, with Python installed:

```powershell
py -m http.server 8000
```

Then open <http://localhost:8000>.

## Change the world

Edit `world.json` to change the mission title and description, board dimensions, starting position and direction, goal, or wall coordinates. Coordinates start at `(0, 0)` in the top-left corner. Directions are `north`, `east`, `south`, and `west`.

The robot movement rules live in `src/game.js`; the browser UI and program controls live in `src/app.js`. New command types can be added to the command definitions and robot execution logic without tying them to the world format.
