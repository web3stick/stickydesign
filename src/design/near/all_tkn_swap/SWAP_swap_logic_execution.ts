import * as near from 'fastintear';
import { fastintear_nearClient } from "../near.config";
import type { SwapQuote, TransactionAction } from "./SWAP_swap_logic_types";

/**
 * Executes swap transaction using FastNEAR with multiple transactions in single wallet popup
 */
export async function executeSwap(quote: SwapQuote): Promise<void> {
  if (!quote.selectedRoute || !fastintear_nearClient) {
    throw new Error("No route selected or FastNEAR not available");
  }

  const route = quote.selectedRoute;
  const instructions = route.execution_instructions;

  if (!instructions || instructions.length === 0) {
    throw new Error("No execution instructions found");
  }

  const accountId = fastintear_nearClient.accountId();
  if (!accountId) {
    throw new Error("No account signed in");
  }

  const transactions: near.Transaction[] = [];

  for (let i = 0; i < instructions.length; i++) {
    const instruction = instructions[i];

    if (instruction.NearTransaction) {
      const { receiver_id, actions } = instruction.NearTransaction;

      const nearActions = actions
        .filter((action: TransactionAction) => action.FunctionCall)
        .map((action: TransactionAction) => {
          const fc = action.FunctionCall as NonNullable<
            typeof action.FunctionCall
          >;
          
          // Parse base64 encoded arguments
          let args = {};
          try {
            args = JSON.parse(atob(fc.args));
          } catch (e) {
            console.error("Error parsing function call arguments:", e);
            throw new Error(`Invalid function call arguments: ${fc.args}`);
          }
          
          return near.actions.functionCall({
            methodName: fc.method_name,
            args: args,
            gas: fc.gas.toString(),
            deposit: fc.deposit.toString(),
          });
        });

      transactions.push({
        signerId: accountId,
        receiverId: receiver_id,
        actions: nearActions,
      });
    }
  }

  // Execute all transactions in a single wallet popup using the adapter
  if (transactions.length > 1) {
    // For multiple transactions, we need to access the adapter directly
    const adapter = (fastintear_nearClient as any).clientAdapter; // Accessing internal adapter
    if (adapter && typeof adapter.sendTransactions === 'function') {
      return await adapter.sendTransactions({ transactions });
    } else {
      // If we can't access the adapter directly, we'll need to process transactions sequentially
      // This is not ideal for swaps where transactions need to be atomic, but it's a fallback
      for (const tx of transactions) {
        await fastintear_nearClient.sendTx({
          receiverId: tx.receiverId,
          actions: tx.actions,
        });
      }
    }
  } else if (transactions.length === 1) {
    // For single transaction, use the standard sendTx method
    return await fastintear_nearClient.sendTx({
      receiverId: transactions[0].receiverId,
      actions: transactions[0].actions,
    });
  } else {
    throw new Error("No valid transactions to execute");
  }
}
