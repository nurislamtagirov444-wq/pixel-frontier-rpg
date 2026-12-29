import Phaser from 'phaser';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload(): void {
    this.load.spritesheet('tileset', './assets/tileset.png', { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('characters', './assets/characters.png', { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('items', './assets/items.png', { frameWidth: 16, frameHeight: 16 });
  }

  create(): void {
    this.scene.start('MainScene');
  }
}
