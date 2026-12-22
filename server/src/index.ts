import { app } from "./app.js";

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(
    `API listening on ${port}; environment ${process.env.NODE_ENV ?? "development"}`
  );
});
