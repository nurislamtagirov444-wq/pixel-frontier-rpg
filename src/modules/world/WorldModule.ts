import Phaser from 'phaser';

export const TILE_SIZE = 16;
export const MAP_WIDTH = 30;
export const MAP_HEIGHT = 20;

// Tile indices from public/assets/tileset.png:
// 0=grass, 1=flower, 2=path, 3=water, 4=tilled, 5=watered, 6=stone, 7=wall, 8=roof, 9=tree, 10=ore, 11=rig
export class WorldModule {
  private scene: Phaser.Scene;
  public collisionLayer!: Phaser.Physics.Arcade.StaticGroup;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  create(): void {
    this.collisionLayer = this.scene.physics.add.staticGroup();

    for (let y = 0; y < MAP_HEIGHT; y++) {
      for (let x = 0; x < MAP_WIDTH; x++) {
        let tile = (x * 7 + y * 13) % 11 === 0 ? 1 : 0;

        // Border trees
        const isBorder = x === 0 || y === 0 || x === MAP_WIDTH - 1 || y === MAP_HEIGHT - 1;
        // Main town road
        const isRoad = (y === 9 && x >= 4 && x <= 25) || (x === 14 && y >= 4 && y <= 16);
        // Farm area (bottom-left)
        const isFarmZone = x >= 4 && x <= 11 && y >= 11 && y <= 16;
        // Mine quarry (top-right)
        const isMineZone = x >= 19 && x <= 26 && y >= 3 && y <= 8;
        // Shop buildings (top-center)
        const isRoof = (y === 3 || y === 4) && ((x >= 11 && x <= 13) || (x >= 16 && x <= 18));
        const isWall = y === 5 && ((x >= 11 && x <= 13) || (x >= 16 && x <= 18));
        // Pond (bottom-right)
        const isWater = x >= 22 && x <= 26 && y >= 13 && y <= 16;

        if (isRoad) tile = 2;
        if (isFarmZone && (x + y) % 5 === 0) tile = 0;
        if (isMineZone) tile = 6;
        if (isWater) tile = 3;
        if (isRoof) tile = 8;
        if (isWall) tile = 7;
        if (isBorder) tile = 9;

        const px = x * TILE_SIZE + TILE_SIZE / 2;
        const py = y * TILE_SIZE + TILE_SIZE / 2;
        const sprite = this.scene.add.image(px, py, 'tileset', tile);
        sprite.setDepth(0);

        if (isBorder || isRoof || isWall || isWater) {
          const collider = this.collisionLayer.create(px, py) as Phaser.Physics.Arcade.Sprite;
          collider.setVisible(false);
          collider.body?.setSize(TILE_SIZE, TILE_SIZE);
          collider.refreshBody();
        }
      }
    }

    this.scene.physics.world.setBounds(0, 0, MAP_WIDTH * TILE_SIZE, MAP_HEIGHT * TILE_SIZE);
    this.scene.cameras.main.setBounds(0, 0, MAP_WIDTH * TILE_SIZE, MAP_HEIGHT * TILE_SIZE);
    this.scene.cameras.main.setZoom(3);
  }
}
