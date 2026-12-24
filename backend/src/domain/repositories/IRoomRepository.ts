import { Result } from "../../shared/Result";
import { SpaceAccess, SpaceType } from "../entities/IndoorMap";

export interface Room {
  id: string;
  number: string;
  name?: string;
  building: string;
  floor: number;
  capacity?: number;
  latitude?: number;
  longitude?: number;
  description?: string;
  nameEn?: string;
  block?: string;
  type?: SpaceType;
  /** Служебный кабинет ученику не показывается. */
  access: SpaceAccess;
  /** Вымышленный кабинет: виден только при DEMO_MODE. */
  isDemo: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface RoomRef {
  building: string;
  number: string;
}

/** Чтение отдаёт все активные кабинеты: видимость по роли и DEMO_MODE решают use cases. */
export interface IRoomRepository {
  getAll(): Promise<Result<Room[]>>;
  getById(id: string): Promise<Result<Room | null>>;
  /** Номер уникален только в пределах корпуса. Порядок: недемонстрационные, затем по корпусу. */
  getByNumber(number: string): Promise<Result<Room[]>>;
  /** Кабинеты на опубликованных планах, проверенные или демонстрационные. */
  findOnPublishedPlans(refs: RoomRef[]): Promise<Result<Room[]>>;
  getByBuilding(building: string): Promise<Result<Room[]>>;
  getByFloor(building: string, floor: number): Promise<Result<Room[]>>;
  save(room: Room): Promise<Result<void>>;
  update(room: Room): Promise<Result<void>>;
}

