# Gridbound prototype

A framework-free browser prototype for building and running a robot movement program.

## Run locally

The page loads `world.json` with `fetch`, so serve this folder over HTTP instead of opening `index.html` directly. For example, with Python installed:

```powershell
py -m http.server 8000
```

Then open <http://localhost:8000>.

## Program controls

Click a command to add it, or drag its grip into the program. Drag a program grip to reorder a step, or drag the step to the remove area. The arrow and remove buttons remain available as alternatives, including on mobile.

## Change the world

Edit `world.json` to change the mission title and description, board dimensions, starting position and direction, goal, or tile contents. Coordinates start at `(0, 0)` in the top-left corner. Directions are `north`, `east`, `south`, and `west`.

Worlds can define `hazards` as puddle coordinates, `items` as key objects (`id`, `name`, `keyId`, and coordinates), `locks` as lock objects (`id`, `keyId`, and coordinates), and `inventorySlots` as the robot's capacity. A robot can move onto a puddle, but that immediately stops execution. `Pick up` collects an item on the robot's square; `Drop item` drops the most recently collected item on the current square; and `Use item` consumes a matching key to open a lock directly in front of the robot. Locked squares block movement until opened. Failed item actions stop execution and report why.

Set `blind` to `true` to hide unexplored tiles. The starting square and every square the robot enters remain visible. Add sensing commands under `sensors` to make them available in that level: `cardinalToWall: true` reveals each cardinal ray through its first wall, `adjacent: true` reveals the eight neighboring squares, and `range: 1` reveals every square within that Chebyshev distance, including diagonals. Omit an option to disable its command; omit `blind` or set it to `false` to show the full board.

The robot movement and item rules live in `src/game.js`; the browser UI and program controls live in `src/app.js`. New command types can be added to the command definitions and robot execution logic without tying them to the world format.
