import type { ProcurementSourceConnector } from "../types";
import { contractsFinderConnector } from "./contracts-finder";
import { findTenderConnector } from "./find-tender";
import { proContractConnector } from "./procontract";
import { publicContractsScotlandConnector } from "./public-contracts-scotland";
import { sell2walesConnector } from "./sell2wales";

/** Every tender portal the app can read. Add a new one here. */
export const CONNECTORS: ProcurementSourceConnector[] = [
  findTenderConnector,
  contractsFinderConnector,
  publicContractsScotlandConnector,
  sell2walesConnector,
  proContractConnector,
];

export function findConnector(
  name: string,
): ProcurementSourceConnector | undefined {
  return CONNECTORS.find((c) => c.sourceName === name);
}
