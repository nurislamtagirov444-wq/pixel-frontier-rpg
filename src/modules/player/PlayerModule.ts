import Phaser from 'phaser';
import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';
import { TILE_SIZE } from '../world/WorldModule';

export class PlayerModule {
  private scene: Phaser.Scene;
  public sprite!: Phaser.Physics.Arcade.Sprite;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private speed = 82;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  create(collisionLayer: Phaser.Physics.Arcade.StaticGroup): void {
    const p = gameStore.get().player;
    this.sprite = this.scene.physics.add.sprite(p.x, p.y, 'characters', 0);
    this.sprite.setDepth(10);
    this.sprite.setCollideWorldBounds(true);
    this.sprite.body?.setSize(10, 10).setOffset(3, 5);

    this.scene.physics.add.collider(this.sprite, collisionLayer);
    this.scene.cameras.main.startFollow(this.sprite, true, 0.15, 0.15);

    if (this.scene.input.keyboard) {
      this.cursors = this.scene.input.keyboard.createCursorKeys();
      this.keys = this.scene.input.keyboard.addKeys('W,A,S,D,E,SPACE') as Record<string, Phaser.Input.Keyboard.Key>;
    }
  }

  update(): void {
    if (!this.cursors || !this.keys) return;
    let vx = 0;
    let vy = 0;

    if (this.cursors.left.isDown || this.keys.A.isDown) vx -= 1;
    if (this.cursors.right.isDown || this.keys.D.isDown) vx += 1;
    if (this.cursors.up.isDown || this.keys.W.isDown) vy -= 1;
    if (this.cursors.down.isDown || this.keys.S.isDown) vy += 1;

    const len = Math.hypot(vx, vy);
    if (len > 0) {
      vx = (vx / len) * this.speed;
      vy = (vy / len) * this.speed;
    }

    this.sprite.setVelocity(vx, vy);

    if (len > 0) {
      const facing = Math.abs(vx) > Math.abs(vy) ? (vx < 0 ? 'left' : 'right') : vy < 0 ? 'up' : 'down';
      const tileX = Math.floor(this.sprite.x / TILE_SIZE);
      const tileY = Math.floor(this.sprite.y / TILE_SIZE);
      gameStore.get().player.x = this.sprite.x;
      gameStore.get().player.y = this.sprite.y;
      gameStore.get().player.facing = facing;
      eventBus.emit('player:moved', { x: this.sprite.x, y: this.sprite.y, tileX, tileY });
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.E) || Phaser.Input.Keyboard.JustDown(this.keys.SPACE)) {
      const facing = gameStore.get().player.facing;
      const dx = facing === 'left' ? -1 : facing === 'right' ? 1 : 0;
      const dy = facing === 'up' ? -1 : facing === 'down' ? 1 : 0;
      const tileX = Math.floor(this.sprite.x / TILE_SIZE) + dx;
      const tileY = Math.floor(this.sprite.y / TILE_SIZE) + dy;
      eventBus.emit('player:interact', { tileX, tileY, facing });
    }
  }
}
