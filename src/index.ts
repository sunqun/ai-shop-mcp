import "dotenv/config";
import { validateOAuthConfig } from "./config";
import { ShopMcpServer } from "./server";

validateOAuthConfig();
const server = new ShopMcpServer();
server.startHttpServer();
