const DIRECTIONS = ["north", "east", "south", "west"];
const DELTAS = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 }
};

function positionKey({ x, y }) {
  return `${x},${y}`;
}

function sameSquare(first, second) {
  return first.x === second.x && first.y === second.y;
}

function isInBounds(world, point) {
  return point.x >= 0 && point.x < world.width
    && point.y >= 0 && point.y < world.height;
}

function findAt(entries, point) {
  return entries.find((entry) => sameSquare(entry, point));
}

function forEachInBounds(world, center, range, callback) {
  for (let y = center.y - range; y <= center.y + range; y += 1) {
    for (let x = center.x - range; x <= center.x + range; x += 1) {
      const point = { x, y };
      if (isInBounds(world, point)) callback(point);
    }
  }
}

function stop(robot, message) {
  return { robot, stopped: true, message };
}

export function createRobotState(world) {
  return {
    ...world.start,
    inventory: [],
    items: world.items.map((item) => ({ ...item })),
    openLocks: [],
    discoveredSquares: [`${world.start.x},${world.start.y}`]
  };
}

export function isAtGoal(robot, goal) {
  return robot.x === goal.x && robot.y === goal.y;
}

export function executeCommand(robot, command, world) {
  const nextRobot = {
    ...robot,
    inventory: [...robot.inventory],
    items: robot.items.map((item) => ({ ...item })),
    openLocks: [...robot.openLocks],
    discoveredSquares: [...robot.discoveredSquares]
  };

  const reveal = (x, y) => {
    const square = positionKey({ x, y });
    if (!nextRobot.discoveredSquares.includes(square)) nextRobot.discoveredSquares.push(square);
  };

  const sensors = world.sensors || {};
  if (command === "peer" || command === "sense" || command === "flare") {
    const isAvailable = command === "peer" ? sensors.peer
      : command === "sense" ? sensors.sense
        : Number.isInteger(sensors.flare) && sensors.flare > 0;
    if (!isAvailable) return stop(nextRobot, "This sensing option is not available in this level.");

    if (command === "peer") {
      for (const direction of DIRECTIONS) {
        const delta = DELTAS[direction];
        let x = robot.x + delta.x;
        let y = robot.y + delta.y;
        while (x >= 0 && x < world.width && y >= 0 && y < world.height) {
          reveal(x, y);
          if (world.walls.some((wall) => wall.x === x && wall.y === y)) break;
          x += delta.x;
          y += delta.y;
        }
      }
    } else {
      const range = command === "sense" ? 1 : sensors.flare;
      forEachInBounds(world, robot, range, ({ x, y }) => {
        if (x !== robot.x || y !== robot.y) reveal(x, y);
      });
    }
    return { robot: nextRobot, stopped: false, message: "The robot scanned its surroundings." };
  }

  if (command === "turnLeft" || command === "turnRight") {
    const turn = command === "turnLeft" ? -1 : 1;
    const directionIndex = DIRECTIONS.indexOf(robot.direction);
    nextRobot.direction = DIRECTIONS[(directionIndex + turn + DIRECTIONS.length) % DIRECTIONS.length];
    return { robot: nextRobot, stopped: false, message: "" };
  }

  if (command === "forward") {
    const delta = DELTAS[robot.direction];
    const nextX = robot.x + delta.x;
    const nextY = robot.y + delta.y;
    const nextPosition = { x: nextX, y: nextY };
    const isOutsideWorld = !isInBounds(world, nextPosition);
    const hitsWall = findAt(world.walls, nextPosition) !== undefined;
    const lockedSquare = world.locks.find((lock) =>
      sameSquare(lock, nextPosition) && !nextRobot.openLocks.includes(lock.id));

    if (isOutsideWorld || hitsWall || lockedSquare) {
      return stop(nextRobot, "The robot is blocked. Try a different route or unlock the square.");
    }

    nextRobot.x = nextX;
    nextRobot.y = nextY;
    reveal(nextX, nextY);
    const enteredHazard = findAt(world.hazards, nextPosition) !== undefined;
    if (enteredHazard) {
      return stop(nextRobot, "The robot stepped into a puddle. Execution stopped.");
    }
    return { robot: nextRobot, stopped: false, message: "" };
  }

  if (command === "pickUp") {
    const itemIndex = nextRobot.items.findIndex((item) => sameSquare(item, robot));
    if (itemIndex === -1) return stop(nextRobot, "There is no item here to pick up.");
    if (nextRobot.inventory.length >= world.inventorySlots) {
      return stop(nextRobot, "The robot's inventory is full.");
    }
    nextRobot.inventory.push(nextRobot.items.splice(itemIndex, 1)[0]);
    return { robot: nextRobot, stopped: false, message: "" };
  }

  if (command === "dropItem") {
    if (nextRobot.inventory.length === 0) {
      return stop(nextRobot, "There is no item to drop.");
    }
    if (findAt(nextRobot.items, robot) !== undefined) {
      return stop(nextRobot, "There is already an item on this square.");
    }
    const item = nextRobot.inventory.pop();
    nextRobot.items.push({ ...item, x: robot.x, y: robot.y });
    return { robot: nextRobot, stopped: false, message: "" };
  }

  if (command === "useItem") {
    const delta = DELTAS[robot.direction];
    const targetX = robot.x + delta.x;
    const targetY = robot.y + delta.y;
    const lock = world.locks.find((candidate) =>
      candidate.x === targetX && candidate.y === targetY
      && !nextRobot.openLocks.includes(candidate.id));
    if (!lock) return stop(nextRobot, "Face a locked square to use a key.");

    const keyIndex = nextRobot.inventory.findIndex((item) =>
      item.type === "key" && item.keyId === lock.keyId);
    if (keyIndex === -1) {
      return stop(nextRobot, "The robot does not have the matching key.");
    }

    nextRobot.inventory.splice(keyIndex, 1);
    nextRobot.openLocks.push(lock.id);
    return { robot: nextRobot, stopped: false, message: "The lock opened. Move forward to continue." };
  }

  throw new Error(`Unknown robot command: ${command}`);
}
