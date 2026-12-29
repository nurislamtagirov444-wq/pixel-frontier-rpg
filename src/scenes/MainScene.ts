import Phaser from 'phaser';
import { WorldModule, TILE_SIZE, MAP_WIDTH, MAP_HEIGHT, type ZoneId } from '../modules/world/WorldModule';
import { getPortal } from '../modules/world/ZoneManager';
import { PlayerModule } from '../modules/player/PlayerModule';
import { EstateModule } from '../modules/estate/EstateModule';
import { EconomyModule } from '../modules/economy/EconomyModule';
import { SocialUiModule } from '../modules/social_ui/SocialUiModule';
import { Sprint2UiModule } from '../modules/social_ui/Sprint2UiModule';
import { AudioModule } from '../modules/audio/AudioModule';
import { MusicModule } from '../modules/audio/MusicModule';
import { DungeonModule } from '../modules/dungeon/DungeonModule';
import { WeatherModule } from '../modules/weather/WeatherModule';
import { IndustrialMiningModule } from '../modules/estate/IndustrialMiningModule';
import { TradeEmpireModule } from '../modules/trade/TradeEmpireModule';
import { VillageLifeModule } from '../modules/social/VillageLifeModule';
import { HeroProgressModule } from '../modules/progression/HeroProgressModule';
import { FishingModule } from '../modules/fishing/FishingModule';
import { eventBus } from '../shared/eventBus';
import { gameStore } from '../shared/gameState';

const PORTAL_COOLDOWN_MS = 650;

export class MainScene extends Phaser.Scene {
  private world!: WorldModule;
  private player!: PlayerModule;
  private estate!: EstateModule;
  private economy!: EconomyModule;
  private socialUi!: SocialUiModule;
  private sprint2Ui!: Sprint2UiModule;
  private audioModule!: AudioModule;
  private musicModule!: MusicModule;
  private dungeon!: DungeonModule;
  private weather!: WeatherModule;
  private industrialMining!: IndustrialMiningModule;
  private tradeEmpire!: TradeEmpireModule;
  private villageLife!: VillageLifeModule;
  private heroProgress!: HeroProgressModule;
  private fishing!: FishingModule;
  private clockAccumulator = 0;
  private lastPortalAt = 0;
  private transitioning = false;

  constructor() {
    super('MainScene');
  }

  create(): void {
    this.audioModule = new AudioModule();
    this.musicModule = new MusicModule();
    this.economy = new EconomyModule();
    this.world = new WorldModule(this);
    this.player = new PlayerModule(this, this.audioModule);
    this.estate = new EstateModule(this);
    this.dungeon = new DungeonModule(this, {
      onEnter: () => {
        this.applyZoneVisibility('dungeon');
        this.musicModule.playTrack('mine');
      },
      onExit: () => {
        if (!this.transitioning) {
          this.switchZone('quarry', { x: 15, y: 4 });
        }
      },
    });
    this.weather = new WeatherModule(this);
    this.industrialMining = new IndustrialMiningModule();
    this.tradeEmpire = new TradeEmpireModule();
    this.villageLife = new VillageLifeModule();
    this.heroProgress = new HeroProgressModule();
    this.fishing = new FishingModule({
      scene: this,
      canFishHere: () => this.world.getZone() === 'village' && !this.dungeon.isActive(),
      canFishAt: (tileX, tileY) => this.world.isWaterTile(tileX, tileY),
    });

    this.socialUi = new SocialUiModule(this, this.economy, this.audioModule, this.player);
    this.sprint2Ui = new Sprint2UiModule(this, {
      dungeon: this.dungeon,
      weather: this.weather,
      mining: this.industrialMining,
      trade: this.tradeEmpire,
      village: this.villageLife,
      progress: this.heroProgress,
      fishing: this.fishing,
      music: this.musicModule,
    });

    this.audioModule.create();
    this.musicModule.create();
    this.economy.create();
    this.world.create();
    this.player.create(this.world.collisionLayer);
    this.dungeon.bindPlayer(this.player.sprite);
    this.estate.create();
    this.weather.create();
    this.industrialMining.create();
    this.tradeEmpire.create();
    this.villageLife.create();
    this.heroProgress.create();
    this.fishing.create();
    this.socialUi.create();
    this.sprint2Ui.create();

    const offMove = eventBus.on('player:moved', ({ tileX, tileY }) => {
      this.tryPortal(tileX, tileY);
    });

    const offInteract = eventBus.on('player:interact', ({ tileX, tileY }) => {
      if (this.dungeon.isActive()) {
        this.dungeon.interactAt(tileX, tileY);
        return;
      }
      this.tryPortal(tileX, tileY);
    });

    // Применить стартовое освещение и часы на 08:00
    eventBus.emit('time:tick', { time: { ...gameStore.get().time } });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offMove();
      offInteract();
      this.transitioning = true;
      this.dungeon.exit();
      this.weather.destroy();
      this.industrialMining.destroy();
      this.tradeEmpire.destroy();
      this.villageLife.destroy();
      this.heroProgress.destroy();
      this.fishing.destroy();
      this.musicModule.destroy();
      this.audioModule.destroy();
    });
  }

  private applyZoneVisibility(zone: ZoneId): void {
    this.world.setZone(zone);
    this.estate.setZone(zone);
    this.socialUi.setZone(zone);
    this.sprint2Ui.setZone(zone);
    this.weather.setVisible(zone !== 'dungeon');
  }

  private tryPortal(tileX: number, tileY: number): void {
    if (this.transitioning || performance.now() - this.lastPortalAt < PORTAL_COOLDOWN_MS) return;
    const zone = this.world.getZone();
    if (zone === 'dungeon') return;

    const portal = getPortal(zone, tileX, tileY);
    if (!portal) return;

    this.lastPortalAt = performance.now();
    if (portal.to === 'dungeon') {
      this.transitioning = true;
      this.fishing.closeMinigame();
      this.dungeon.enter(1);
      this.transitioning = false;
      return;
    }

    this.switchZone(portal.to, portal.spawn);
  }

  private switchZone(target: ZoneId, spawnTile?: { x: number; y: number }): void {
    if (this.transitioning || target === 'dungeon') return;
    this.transitioning = true;
    this.lastPortalAt = performance.now();
    this.fishing.closeMinigame();

    if (this.dungeon.isActive()) {
      this.dungeon.exit();
    }

    this.applyZoneVisibility(target);

    const sx = (spawnTile?.x ?? (target === 'village' ? 12 : 2)) + 0.5;
    const sy = (spawnTile?.y ?? (target === 'village' ? 10 : 9)) + 0.5;
    const px = sx * TILE_SIZE;
    const py = sy * TILE_SIZE;

    this.player.sprite.setPosition(px, py);
    this.player.sprite.setVelocity(0, 0);
    this.physics.world.setBounds(0, 0, MAP_WIDTH * TILE_SIZE, MAP_HEIGHT * TILE_SIZE);
    this.cameras.main.setBounds(0, 0, MAP_WIDTH * TILE_SIZE, MAP_HEIGHT * TILE_SIZE);
    gameStore.update((s) => {
      s.player.x = px;
      s.player.y = py;
    });

    const hour = gameStore.get().time.hour;
    this.musicModule.playTrack(hour >= 20 || hour <= 5 ? 'village_night' : 'village_day');

    eventBus.emit('toast:show', {
      text:
        target === 'quarry'
          ? 'Горный карьер: жилы руды, авто-буры и вход в шахту.'
          : 'Деревня: дом, сад, лавка, кузница и пруд.',
      color: target === 'quarry' ? '#bae6fd' : '#4ade80',
    });

    this.transitioning = false;
  }

  update(_time: number, delta: number): void {
    this.player.update();
    if (!this.dungeon.isActive()) {
      this.weather.update(delta);
    } else {
      this.dungeon.update(delta, this.player.sprite.x, this.player.sprite.y);
    }

    // 10 игровых минут каждые 1.5 реальные секунды
    this.clockAccumulator += delta;
    if (this.clockAccumulator >= 1500) {
      this.clockAccumulator -= 1500;
      let triggeredNewDay = false;
      gameStore.update((s) => {
        s.time.minute += 10;
        if (s.time.minute >= 60) {
          s.time.minute = 0;
          s.time.hour += 1;
        }
        if (s.time.hour >= 24) {
          s.time.hour = 6;
          s.time.day += 1;
          s.player.energy = s.player.maxEnergy;
          triggeredNewDay = true;
        }
      });
      const current = gameStore.get().time;
      eventBus.emit('time:tick', { time: { ...current } });
      if (triggeredNewDay) {
        eventBus.emit('time:newDay', { day: current.day });
        gameStore.save();
      }
    }
  }
}
