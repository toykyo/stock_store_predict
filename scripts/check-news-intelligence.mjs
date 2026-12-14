import { closePool, withClient } from "./lib/db.mjs";

async function main() {
  const status = await withClient(async (client) => {
    const result = await client.query(`
      select
        (select count(*)::integer from economic_news_article) as article_count,
        (select count(*)::integer from economic_news_topic where topic_date = current_date) as today_topic_count,
        (select count(*)::integer from economic_news_topic where topic_date = current_date and llm_model is not null) as today_llm_topic_count,
        (select count(*)::integer from economic_news_factor_impact i join economic_news_topic t on t.topic_id = i.topic_id where t.topic_date = current_date) as today_impact_count,
        (select count(*)::integer from economic_news_stock_attention a join economic_news_topic t on t.topic_id = a.topic_id where t.topic_date = current_date) as today_attention_count,
        (select max(collected_at) from economic_news_article) as latest_article_collected_at
    `);
    return result.rows[0];
  });
  console.log(JSON.stringify(status, null, 2));
}

main().catch((error) => {
  console.error("[news] status check failed");
  console.error(error);
  process.exitCode = 1;
}).finally(closePool);
