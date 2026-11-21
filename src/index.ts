import "dotenv/config";
import { ShopMcpServer } from "./server";

const server = new ShopMcpServer();
server.startHttpServer();
